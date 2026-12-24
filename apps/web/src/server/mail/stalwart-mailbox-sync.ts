import { createHash } from "node:crypto";
import { MailboxFolder, PrismaClient } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import { env } from "~/env";
import { getDocumentUploadUrl } from "~/server/service/storage-service";
import { decryptMailboxCredential } from "./mailbox-store-crypto";
import { jmapMethodResult, StalwartJmapClient } from "./stalwart-jmap";
import { mailboxLabelIdFromStalwartKeyword } from "./stalwart-labels";
import { mailboxSearchText } from "./mailbox-search";
import { validateAttachmentPayload } from "./mailbox-attachments";
import {
  markSearchIndexFailed,
  markSearchIndexReady,
  markSearchIndexRebuilding,
  type SearchIndexStateDb,
} from "./mailbox-search-index-state";
import {
  releaseMailboxQuota,
  reserveMailboxQuota,
} from "~/server/service/mailbox-quota-service";

const USING = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"];
const MAIL_ACCOUNT = "urn:ietf:params:jmap:mail";
const MAX_MAILBOX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
export const MAX_MIME_PART_DEPTH = 20;
export const MAX_MIME_PARTS = 1_000;

type StoreMailbox = { id: string; role?: string; name: string };
type StoreAddress = { email?: string; name?: string };
type StoreEmail = {
  id: string;
  messageId?: string[];
  threadId?: string;
  mailboxIds?: Record<string, boolean>;
  keywords?: Record<string, boolean>;
  from?: StoreAddress[];
  to?: StoreAddress[];
  cc?: StoreAddress[];
  bcc?: StoreAddress[];
  subject?: string;
  receivedAt?: string;
  size?: number;
  bodyValues?: Record<string, { value?: string; type?: string }>;
  bodyStructure?: StorePart;
};
export type StorePart = {
  blobId?: string;
  name?: string;
  type?: string;
  size?: number;
  disposition?: string;
  subParts?: StorePart[];
};

function localId(seed: string) {
  return `c${createHash("sha256").update(seed).digest("hex").slice(0, 24)}`;
}

function addressList(addresses: StoreAddress[] | undefined) {
  return (addresses ?? [])
    .map((address) => address.email)
    .filter((address): address is string => Boolean(address));
}

function bodyText(email: StoreEmail) {
  const values = Object.values(email.bodyValues ?? {});
  return (
    values.find((value) => value.type === "text/plain")?.value ??
    values[0]?.value ??
    null
  );
}

export function attachmentParts(
  part: StorePart | undefined,
  depth = 0,
  state = { count: 0 },
): StorePart[] {
  if (!part) return [];
  if (depth > MAX_MIME_PART_DEPTH || state.count >= MAX_MIME_PARTS) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "MIME structure exceeds mailbox limits",
    });
  }
  state.count += 1;
  const current =
    part.blobId && (part.disposition === "attachment" || Boolean(part.name))
      ? [part]
      : [];
  return current.concat(
    (part.subParts ?? []).flatMap((child) =>
      attachmentParts(child, depth + 1, state),
    ),
  );
}

function safeAttachmentName(value: string) {
  return (
    value
      .trim()
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 120) || "attachment"
  );
}

function folderFor(email: StoreEmail, mailboxes: StoreMailbox[]) {
  const roles = new Set(
    Object.keys(email.mailboxIds ?? {})
      .map((id) => mailboxes.find((mailbox) => mailbox.id === id)?.role)
      .filter(Boolean),
  );
  if (roles.has("sent")) return MailboxFolder.SENT;
  if (roles.has("drafts")) return MailboxFolder.DRAFTS;
  if (roles.has("trash")) return MailboxFolder.TRASH;
  if (roles.has("junk")) return MailboxFolder.SPAM;
  if (roles.has("archive")) return MailboxFolder.ARCHIVE;
  return MailboxFolder.INBOX;
}

export async function syncStalwartMailbox(
  db: PrismaClient,
  mailbox: {
    id: string;
    teamId: number;
    storeAccountId: string | null;
    storeCredentialCiphertext: string | null;
  },
  baseUrl?: string,
) {
  if (!mailbox.storeAccountId || !mailbox.storeCredentialCiphertext) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Mailbox is not provisioned in the Stalwart store",
    });
  }
  const client = new StalwartJmapClient(
    decryptMailboxCredential(mailbox.storeCredentialCiphertext),
    baseUrl,
  );
  const session = await client.session();
  const accountId = session.primaryAccounts?.[MAIL_ACCOUNT] as
    string | undefined;
  if (!accountId || accountId !== mailbox.storeAccountId) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message:
        "Stalwart mailbox identity does not match the provisioned account",
    });
  }
  const mailboxesResponse = await client.call(USING, [
    [
      "Mailbox/get",
      { accountId, ids: null, properties: ["id", "name", "role"] },
      "mailboxes",
    ],
  ]);
  const mailboxes = (jmapMethodResult(mailboxesResponse, "mailboxes").list ??
    []) as StoreMailbox[];
  const queryResponse = await client.call(USING, [
    [
      "Email/query",
      {
        accountId,
        limit: 200,
        sort: [{ property: "receivedAt", isAscending: false }],
      },
      "query",
    ],
  ]);
  const ids = (jmapMethodResult(queryResponse, "query").ids ?? []) as string[];
  if (!ids.length) return 0;
  const emailResponse = await client.call(USING, [
    [
      "Email/get",
      {
        accountId,
        ids,
        properties: [
          "id",
          "messageId",
          "threadId",
          "mailboxIds",
          "keywords",
          "from",
          "to",
          "cc",
          "bcc",
          "subject",
          "receivedAt",
          "size",
          "bodyValues",
          "bodyStructure",
        ],
        fetchTextBodyValues: true,
        bodyProperties: ["partId", "type"],
      },
      "emails",
    ],
  ]);
  const emails = (jmapMethodResult(emailResponse, "emails").list ??
    []) as StoreEmail[];
  const labels = await db.mailboxLabel.findMany({
    where: { mailboxId: mailbox.id },
    select: { id: true },
  });
  const knownLabelIds = new Set(labels.map((label) => label.id));
  for (const email of emails) {
    const threadSeed = email.threadId ?? email.id;
    const existing = await db.mailboxMessage.findUnique({
      where: { storeEmailId: email.id },
      select: {
        id: true,
        mailboxId: true,
        sizeBytes: true,
        attachments: { select: { sizeBytes: true } },
      },
    });
    if (existing && existing.mailboxId !== mailbox.id) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "Stalwart message belongs to another mailbox",
      });
    }
    const parts = attachmentParts(email.bodyStructure);
    const importedAttachments: Array<{
      filename: string;
      mimeType: string;
      sizeBytes: number;
      storageKey: string;
    }> = [];
    for (const part of parts) {
      if (
        !part.blobId ||
        !part.name ||
        (part.size ?? 0) > MAX_MAILBOX_ATTACHMENT_BYTES
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "Stalwart attachment exceeds the mailbox limit or has no name",
        });
      }
      const bytes = await client.downloadBlob(
        accountId,
        part.blobId,
        part.name,
      );
      if (bytes.length !== part.size) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Stalwart attachment size does not match metadata",
        });
      }
      const filename = safeAttachmentName(part.name);
      validateAttachmentPayload(
        bytes,
        filename,
        part.type ?? "application/octet-stream",
      );
      const storageKey = `mailbox-attachments/${mailbox.id}/store-${email.id}-${localId(part.blobId)}-${filename}`;
      const uploadUrl = await getDocumentUploadUrl(
        storageKey,
        part.type ?? "application/octet-stream",
      );
      const upload = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "content-type": part.type ?? "application/octet-stream" },
        body: new Uint8Array(bytes),
      });
      if (!upload.ok) {
        throw new TRPCError({
          code: "SERVICE_UNAVAILABLE",
          message: "Mailbox attachment storage upload failed",
        });
      }
      importedAttachments.push({
        filename,
        mimeType: part.type ?? "application/octet-stream",
        sizeBytes: bytes.length,
        storageKey,
      });
    }
    const nextBytes =
      (email.size ?? 0) +
      importedAttachments.reduce(
        (total, attachment) => total + attachment.sizeBytes,
        0,
      );
    const previousBytes =
      (existing?.sizeBytes ?? 0) +
      (existing?.attachments.reduce(
        (total, attachment) => total + attachment.sizeBytes,
        0,
      ) ?? 0);
    await db.$transaction(async (tx) => {
      if (nextBytes > previousBytes) {
        await reserveMailboxQuota(tx, {
          teamId: mailbox.teamId,
          mailboxId: mailbox.id,
          bytes: nextBytes - previousBytes,
        });
      } else if (previousBytes > nextBytes) {
        await releaseMailboxQuota(tx, {
          teamId: mailbox.teamId,
          mailboxId: mailbox.id,
          bytes: previousBytes - nextBytes,
        });
      }
      const projected = await tx.mailboxMessage.upsert({
        where: { storeEmailId: email.id },
        create: {
          mailboxId: mailbox.id,
          teamId: mailbox.teamId,
          messageId: localId(`message:${email.id}`),
          storeEmailId: email.id,
          storeMessageId: email.messageId?.[0],
          storeThreadId: email.threadId,
          threadId: localId(`thread:${threadSeed}`),
          folder: folderFor(email, mailboxes),
          from: addressList(email.from)[0] ?? "unknown@invalid",
          to: addressList(email.to),
          cc: addressList(email.cc),
          bcc: addressList(email.bcc),
          subject: email.subject ?? "(sem assunto)",
          text: bodyText(email),
          searchText: mailboxSearchText({
            from: addressList(email.from)[0] ?? "unknown@invalid",
            to: addressList(email.to),
            cc: addressList(email.cc),
            bcc: addressList(email.bcc),
            subject: email.subject ?? "(sem assunto)",
            text: bodyText(email),
          }),
          isRead: Boolean(email.keywords?.$seen),
          isStarred: Boolean(email.keywords?.$flagged),
          sizeBytes: email.size ?? 0,
        },
        update: {
          mailboxId: mailbox.id,
          storeMessageId: email.messageId?.[0],
          storeThreadId: email.threadId,
          threadId: localId(`thread:${threadSeed}`),
          folder: folderFor(email, mailboxes),
          from: addressList(email.from)[0] ?? "unknown@invalid",
          to: addressList(email.to),
          cc: addressList(email.cc),
          bcc: addressList(email.bcc),
          subject: email.subject ?? "(sem assunto)",
          text: bodyText(email),
          searchText: mailboxSearchText({
            from: addressList(email.from)[0] ?? "unknown@invalid",
            to: addressList(email.to),
            cc: addressList(email.cc),
            bcc: addressList(email.bcc),
            subject: email.subject ?? "(sem assunto)",
            text: bodyText(email),
          }),
          isRead: Boolean(email.keywords?.$seen),
          isStarred: Boolean(email.keywords?.$flagged),
          sizeBytes: email.size ?? 0,
        },
        select: { id: true },
      });
      await tx.mailboxMessageAttachment.deleteMany({
        where: { messageId: projected.id },
      });
      if (importedAttachments.length) {
        await tx.mailboxMessageAttachment.createMany({
          data: importedAttachments.map((attachment) => ({
            ...attachment,
            messageId: projected.id,
            mailboxId: mailbox.id,
          })),
        });
      }
      await tx.mailboxMessageLabel.deleteMany({
        where: { messageId: projected.id },
      });
      for (const labelId of Object.keys(email.keywords ?? {})
        .map(mailboxLabelIdFromStalwartKeyword)
        .filter((labelId): labelId is string =>
          Boolean(labelId && knownLabelIds.has(labelId)),
        )) {
        await tx.mailboxMessageLabel.create({
          data: { messageId: projected.id, labelId, mailboxId: mailbox.id },
        });
      }
    });
  }
  return emails.length;
}

export async function syncConfiguredMailbox(
  db: PrismaClient,
  teamId: number,
  mailboxId: string,
) {
  if (env.DZ23_MAILBOX_STORE !== "stalwart") return 0;
  const mailbox = await db.mailbox.findFirst({
    where: { id: mailboxId, teamId, enabled: true },
    select: {
      id: true,
      teamId: true,
      storeAccountId: true,
      storeCredentialCiphertext: true,
    },
  });
  if (!mailbox) return 0;
  // CI and deployment regenerate Prisma. Keep the compatibility assertion at
  // this boundary for local Windows workspaces with a locked old client.
  const searchIndexDb = db as PrismaClient & SearchIndexStateDb;
  await markSearchIndexRebuilding(searchIndexDb, teamId, mailboxId);
  try {
    const indexedMessageCount = await syncStalwartMailbox(db, mailbox);
    await markSearchIndexReady(
      searchIndexDb,
      teamId,
      mailboxId,
      indexedMessageCount,
    );
    return indexedMessageCount;
  } catch (error) {
    await markSearchIndexFailed(searchIndexDb, teamId, mailboxId, error);
    throw error;
  }
}
