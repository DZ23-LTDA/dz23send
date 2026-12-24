import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { lookup } from "node:dns/promises";
import { ImapFlow } from "imapflow";
import { simpleParser, type AddressObject } from "mailparser";
import {
  MailboxFolder,
  MailboxImportStatus,
  PrismaClient,
} from "@prisma/client";
import { TRPCError } from "@trpc/server";
import {
  getDocumentUploadUrl,
  deleteDocumentObject,
} from "~/server/service/storage-service";
import { mailboxSearchText } from "./mailbox-search";
import { validateAttachmentPayload } from "./mailbox-attachments";
import {
  releaseMailboxQuota,
  reserveMailboxQuota,
} from "~/server/service/mailbox-quota-service";

export const MAX_IMAP_IMPORT_MESSAGES = 10_000;
export const MAX_IMAP_MESSAGE_BYTES = 25 * 1024 * 1024;
export const MAX_IMAP_ATTACHMENT_BYTES = 25 * 1024 * 1024;

export type ImapImportInput = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  folder: string;
};

type ImapMessage = { uid: number; source: Buffer; internalDate?: Date };

function normalizedHost(host: string) {
  return host.trim().toLowerCase().replace(/\.$/, "");
}

function sourceFingerprint(input: ImapImportInput) {
  return createHash("sha256")
    .update(
      `${normalizedHost(input.host)}|${input.port}|${input.user}|${input.folder}`,
    )
    .digest("hex");
}

function addressValues(address: AddressObject | AddressObject[] | undefined) {
  const values = Array.isArray(address)
    ? address.flatMap((item) => item.value)
    : (address?.value ?? []);
  return values
    .map((item) => item.address?.trim().toLowerCase())
    .filter((item): item is string => Boolean(item));
}

function stableMessageId(seed: string) {
  return `c${createHash("sha256").update(seed).digest("hex").slice(0, 24)}`;
}

function assertSafeFolder(folder: string) {
  const value = folder.trim();
  if (!value || value.length > 255 || /[\r\n]/.test(value)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Invalid IMAP folder",
    });
  }
  return value;
}

async function assertPublicImapHost(host: string) {
  const value = normalizedHost(host);
  if (!value || value.length > 253 || /[\r\n/\\]/.test(value)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid IMAP host" });
  }
  if (isIP(value) && isPrivateAddress(value)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "IMAP host must resolve to a public address",
    });
  }
  return value;
}

async function resolvePublicImapEndpoint(host: string) {
  const value = await assertPublicImapHost(host);
  const addresses = isIP(value)
    ? [value]
    : (await lookup(value, { all: true })).map((row) => row.address);
  if (
    !addresses.length ||
    addresses.some((address) => isPrivateAddress(address))
  ) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "IMAP host must resolve to a public address",
    });
  }
  if (isIP(value)) return { connectHost: value, tlsServername: undefined };
  // Connect to the address that was checked. Re-resolving the hostname inside
  // ImapFlow would re-open a DNS-rebinding window after the SSRF validation.
  return {
    connectHost: addresses[0]!,
    tlsServername: value,
  };
}

function isPrivateAddress(address: string) {
  if (
    address === "127.0.0.1" ||
    address === "::1" ||
    address === "0.0.0.0" ||
    address === "::"
  )
    return true;
  if (address.includes(":")) {
    const lower = address.toLowerCase();
    return (
      lower.startsWith("fc") ||
      lower.startsWith("fd") ||
      lower.startsWith("fe8") ||
      lower.startsWith("fe9") ||
      lower.startsWith("fea") ||
      lower.startsWith("feb")
    );
  }
  const octets = address.split(".").map(Number);
  const [first, second] = octets;
  return (
    octets.length === 4 &&
    first !== undefined &&
    second !== undefined &&
    (first === 10 ||
      first === 127 ||
      (first === 172 && second >= 16 && second <= 31) ||
      (first === 192 && second === 168) ||
      (first === 169 && second === 254))
  );
}

function folderFromSource(folder: string) {
  const lower = folder.toLowerCase();
  if (lower.includes("sent")) return MailboxFolder.SENT;
  if (lower.includes("draft")) return MailboxFolder.DRAFTS;
  if (lower.includes("spam") || lower.includes("junk"))
    return MailboxFolder.SPAM;
  if (lower.includes("trash") || lower.includes("deleted"))
    return MailboxFolder.TRASH;
  if (lower.includes("archive")) return MailboxFolder.ARCHIVE;
  return MailboxFolder.INBOX;
}

function parsedAddress(
  address: AddressObject | AddressObject[] | undefined,
  fallback: string,
) {
  return addressValues(address)[0] ?? fallback;
}

async function persistMessage(
  db: PrismaClient,
  teamId: number,
  mailboxId: string,
  runId: string,
  fingerprint: string,
  folder: MailboxFolder,
  uid: number,
  source: Buffer,
  internalDate?: Date,
) {
  const storeEmailId = `imap:${fingerprint}:${uid}`;
  const existing = await db.mailboxMessage.findUnique({
    where: { storeEmailId },
    select: { id: true, mailboxId: true },
  });
  if (existing) {
    if (existing.mailboxId !== mailboxId) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "IMAP message belongs to another mailbox",
      });
    }
    return {
      kind: "skipped" as const,
      id: existing.id,
      attachmentKeys: [] as string[],
    };
  }

  if (source.byteLength > MAX_IMAP_MESSAGE_BYTES) {
    throw new TRPCError({
      code: "PAYLOAD_TOO_LARGE",
      message: "IMAP message exceeds the 25 MiB limit",
    });
  }
  const parsed = await simpleParser(source);
  const from = parsedAddress(parsed.from, "unknown@invalid");
  const to = addressValues(parsed.to);
  const cc = addressValues(parsed.cc);
  const bcc = addressValues(parsed.bcc);
  const messageId = parsed.messageId?.trim() || storeEmailId;
  const localMessageId = stableMessageId(
    `imap-local:${mailboxId}:${storeEmailId}`,
  );
  const attachmentBytes = parsed.attachments.reduce(
    (total, attachment) => total + attachment.content.byteLength,
    0,
  );
  const reservedBytes = source.byteLength + attachmentBytes;
  const created = await db.$transaction(async (tx) => {
    await reserveMailboxQuota(tx, { teamId, mailboxId, bytes: reservedBytes });
    return tx.mailboxMessage.create({
      data: {
        mailboxId,
        teamId,
        messageId: localMessageId,
        storeEmailId,
        storeMessageId: messageId,
        threadId: stableMessageId(
          `imap-thread:${mailboxId}:${parsed.inReplyTo ?? messageId}`,
        ),
        folder,
        from,
        to,
        cc,
        bcc,
        subject: parsed.subject?.trim() || "(sem assunto)",
        text: parsed.text?.trim() || null,
        html: typeof parsed.html === "string" ? parsed.html : null,
        searchText: mailboxSearchText({
          from,
          to,
          cc,
          bcc,
          subject: parsed.subject ?? "(sem assunto)",
          text: parsed.text ?? null,
        }),
        isRead: false,
        sizeBytes: source.byteLength,
        createdAt: internalDate ?? new Date(),
      },
      select: { id: true },
    });
  });

  const attachmentKeys: string[] = [];
  try {
    for (const attachment of parsed.attachments) {
      if (attachment.content.byteLength > MAX_IMAP_ATTACHMENT_BYTES) {
        throw new TRPCError({
          code: "PAYLOAD_TOO_LARGE",
          message: "IMAP attachment exceeds the 25 MiB limit",
        });
      }
      const filename =
        (attachment.filename || "attachment")
          .replace(/[^a-zA-Z0-9._-]/g, "_")
          .slice(0, 120) || "attachment";
      validateAttachmentPayload(
        attachment.content,
        filename,
        attachment.contentType || "application/octet-stream",
      );
      const storageKey = `mailbox-attachments/${mailboxId}/import-${runId}-${created.id}-${attachmentKeys.length}-${filename}`;
      const uploadUrl = await getDocumentUploadUrl(
        storageKey,
        attachment.contentType || "application/octet-stream",
      );
      const upload = await fetch(uploadUrl, {
        method: "PUT",
        headers: {
          "content-type": attachment.contentType || "application/octet-stream",
        },
        body: new Uint8Array(attachment.content),
      });
      if (!upload.ok)
        throw new TRPCError({
          code: "SERVICE_UNAVAILABLE",
          message: "IMAP attachment storage upload failed",
        });
      attachmentKeys.push(storageKey);
      await db.mailboxMessageAttachment.create({
        data: {
          messageId: created.id,
          mailboxId,
          filename,
          mimeType: attachment.contentType || "application/octet-stream",
          sizeBytes: attachment.content.byteLength,
          storageKey,
        },
      });
    }
  } catch (error) {
    await Promise.allSettled(
      attachmentKeys.map((key) => deleteDocumentObject(key)),
    );
    await db.$transaction(async (tx) => {
      await tx.mailboxMessage.delete({ where: { id: created.id } });
      await releaseMailboxQuota(tx, {
        teamId,
        mailboxId,
        bytes: reservedBytes,
      });
    });
    throw error;
  }
  return { kind: "imported" as const, id: created.id, attachmentKeys };
}

export async function importAuthorizedImapMailbox(
  db: PrismaClient,
  mailboxId: string,
  input: ImapImportInput,
) {
  if (!Number.isInteger(input.port) || input.port < 1 || input.port > 65535) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid IMAP port" });
  }
  if (!input.secure) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "IMAP migration requires TLS",
    });
  }
  if (!input.user.trim() || !input.password) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "IMAP credentials are required",
    });
  }
  const folder = assertSafeFolder(input.folder);
  const endpoint = await resolvePublicImapEndpoint(input.host);
  const fingerprint = sourceFingerprint({ ...input, host: input.host, folder });
  const mailbox = await db.mailbox.findUnique({
    where: { id: mailboxId },
    select: { id: true, enabled: true, teamId: true },
  });
  if (!mailbox?.enabled)
    throw new TRPCError({ code: "NOT_FOUND", message: "Mailbox not found" });
  const run = await db.mailboxImportRun.create({
    data: {
      mailboxId,
      teamId: mailbox.teamId,
      sourceFingerprint: fingerprint,
      sourceFolder: folder,
    },
    select: { id: true },
  });
  const client = new ImapFlow({
    host: endpoint.connectHost,
    port: input.port,
    secure: input.secure,
    auth: { user: input.user, pass: input.password },
    tls: {
      rejectUnauthorized: true,
      ...(endpoint.tlsServername ? { servername: endpoint.tlsServername } : {}),
    },
    logger: false,
  });
  const importedIds: string[] = [];
  let skippedCount = 0;
  try {
    await client.connect();
    const lock = await client.getMailboxLock(folder);
    try {
      let seen = 0;
      for await (const message of client.fetch(
        "1:*",
        { uid: true, source: true, internalDate: true },
        { uid: true },
      ) as AsyncIterable<ImapMessage>) {
        if (++seen > MAX_IMAP_IMPORT_MESSAGES)
          throw new TRPCError({
            code: "PAYLOAD_TOO_LARGE",
            message: "IMAP import exceeds the 10,000-message limit",
          });
        const result = await persistMessage(
          db,
          mailbox.teamId,
          mailboxId,
          run.id,
          fingerprint,
          folderFromSource(folder),
          message.uid,
          Buffer.from(message.source),
          message.internalDate,
        );
        if (result.kind === "imported") importedIds.push(result.id);
        else skippedCount += 1;
      }
    } finally {
      lock.release();
    }
    await client.logout();
    await db.mailboxImportRun.update({
      where: { id: run.id },
      data: {
        status: MailboxImportStatus.COMPLETED,
        messageIds: importedIds,
        importedCount: importedIds.length,
        skippedCount,
        completedAt: new Date(),
      },
    });
    return { runId: run.id, importedCount: importedIds.length, skippedCount };
  } catch (error) {
    try {
      await client.logout();
    } catch {
      client.close();
    }
    await db.mailboxImportRun.update({
      where: { id: run.id },
      data: {
        status: MailboxImportStatus.FAILED,
        messageIds: importedIds,
        importedCount: importedIds.length,
        skippedCount,
        error:
          error instanceof Error
            ? error.message.slice(0, 500)
            : "IMAP import failed",
      },
    });
    throw error;
  }
}

export async function rollbackImapMailboxImport(
  db: PrismaClient,
  mailboxId: string,
  runId: string,
) {
  const run = await db.mailboxImportRun.findFirst({
    where: { id: runId, mailboxId },
    select: { id: true, status: true, messageIds: true },
  });
  if (!run)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "IMAP import run not found",
    });
  if (run.status === MailboxImportStatus.ROLLED_BACK)
    return { runId: run.id, deletedCount: 0 };
  const messages = await db.mailboxMessage.findMany({
    where: {
      id: { in: run.messageIds },
      mailboxId,
      storeEmailId: { startsWith: "imap:" },
    },
    select: {
      id: true,
      sizeBytes: true,
      attachments: { select: { storageKey: true, sizeBytes: true } },
    },
  });
  await Promise.all(
    messages.flatMap((message) =>
      message.attachments.map((attachment) =>
        deleteDocumentObject(attachment.storageKey),
      ),
    ),
  );
  const deleted = await db.$transaction(async (tx) => {
    const result = await tx.mailboxMessage.deleteMany({
      where: { id: { in: messages.map((message) => message.id) }, mailboxId },
    });
    if (result.count > 0) {
      const bytes = messages.reduce(
        (total, message) =>
          total +
          message.sizeBytes +
          message.attachments.reduce(
            (attachmentTotal, attachment) =>
              attachmentTotal + attachment.sizeBytes,
            0,
          ),
        0,
      );
      await releaseMailboxQuota(tx, {
        teamId: (
          await tx.mailbox.findUniqueOrThrow({
            where: { id: mailboxId },
            select: { teamId: true },
          })
        ).teamId,
        mailboxId,
        bytes,
      });
    }
    return result;
  });
  await db.mailboxImportRun.update({
    where: { id: run.id },
    data: { status: MailboxImportStatus.ROLLED_BACK, rolledBackAt: new Date() },
  });
  return { runId: run.id, deletedCount: deleted.count };
}
