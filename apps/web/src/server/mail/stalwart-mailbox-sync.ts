import { createHash, randomUUID } from "node:crypto";
import { MailboxFolder, PrismaClient } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import { env } from "~/env";
import { decryptMailboxCredential } from "./mailbox-store-crypto";
import { jmapMethodResult, StalwartJmapClient } from "./stalwart-jmap";

const USING = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"];
const MAIL_ACCOUNT = "urn:ietf:params:jmap:mail";

type StoreMailbox = { id: string; role?: string; name: string };
type StoreAddress = { email?: string; name?: string };
type StoreEmail = {
  id: string;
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
  return values.find((value) => value.type === "text/plain")?.value ?? values[0]?.value ?? null;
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
  const accountId = session.primaryAccounts?.[MAIL_ACCOUNT] as string | undefined;
  if (!accountId || accountId !== mailbox.storeAccountId) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "Stalwart mailbox identity does not match the provisioned account",
    });
  }
  const mailboxesResponse = await client.call(USING, [
    [
      "Mailbox/get",
      { accountId, ids: null, properties: ["id", "name", "role"] },
      "mailboxes",
    ],
  ]);
  const mailboxes = (jmapMethodResult(mailboxesResponse, "mailboxes").list ?? []) as StoreMailbox[];
  const queryResponse = await client.call(USING, [
    [
      "Email/query",
      { accountId, limit: 200, sort: [{ property: "receivedAt", isAscending: false }] },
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
        ],
        fetchTextBodyValues: true,
        bodyProperties: ["partId", "type"],
      },
      "emails",
    ],
  ]);
  const emails = (jmapMethodResult(emailResponse, "emails").list ?? []) as StoreEmail[];
  for (const email of emails) {
    const threadSeed = email.threadId ?? email.id;
    await db.mailboxMessage.upsert({
      where: { storeEmailId: email.id },
      create: {
        mailboxId: mailbox.id,
        messageId: localId(`message:${email.id}:${randomUUID()}`),
        storeEmailId: email.id,
        storeThreadId: email.threadId,
        threadId: localId(`thread:${threadSeed}`),
        folder: folderFor(email, mailboxes),
        from: addressList(email.from)[0] ?? "unknown@invalid",
        to: addressList(email.to),
        cc: addressList(email.cc),
        bcc: addressList(email.bcc),
        subject: email.subject ?? "(sem assunto)",
        text: bodyText(email),
        isRead: Boolean(email.keywords?.$seen),
        isStarred: Boolean(email.keywords?.$flagged),
        sizeBytes: email.size ?? 0,
      },
      update: {
        mailboxId: mailbox.id,
        storeThreadId: email.threadId,
        threadId: localId(`thread:${threadSeed}`),
        folder: folderFor(email, mailboxes),
        from: addressList(email.from)[0] ?? "unknown@invalid",
        to: addressList(email.to),
        cc: addressList(email.cc),
        bcc: addressList(email.bcc),
        subject: email.subject ?? "(sem assunto)",
        text: bodyText(email),
        isRead: Boolean(email.keywords?.$seen),
        isStarred: Boolean(email.keywords?.$flagged),
        sizeBytes: email.size ?? 0,
      },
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
    select: { id: true, storeAccountId: true, storeCredentialCiphertext: true },
  });
  if (!mailbox) return 0;
  return syncStalwartMailbox(db, mailbox);
}
