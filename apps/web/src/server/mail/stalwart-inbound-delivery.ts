import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { decryptMailboxCredential } from "./mailbox-store-crypto";
import { jmapMethodResult, StalwartJmapClient } from "./stalwart-jmap";

export const MAX_INBOUND_MAILBOX_BYTES = 25 * 1024 * 1024;

export type InboundMailboxInput = {
  teamId: number;
  mailboxId: string;
  messageId: string;
  raw: string;
};

function stableMessageId(input: InboundMailboxInput) {
  const headerMessageId = input.raw.match(/^message-id\s*:\s*(<[^>\r\n]+>|[^\r\n]+)/im)?.[1]?.trim();
  const normalized = headerMessageId || input.messageId.trim();
  if (normalized) return normalized;
  const digest = createHash("sha256").update(input.raw).digest("hex");
  return `<${digest}@dz23.local>`;
}

/** Imports one inbound RFC822 message into the provisioned mailbox account. */
export async function deliverInboundMailbox(
  db: PrismaClient,
  input: InboundMailboxInput,
  baseUrl?: string,
) {
  if (!Number.isSafeInteger(input.teamId) || !input.mailboxId || !input.raw) {
    throw new Error("INVALID_MAILBOX_DELIVERY");
  }
  if (Buffer.byteLength(input.raw, "utf8") > MAX_INBOUND_MAILBOX_BYTES) {
    throw new Error("MAILBOX_MESSAGE_TOO_LARGE");
  }

  const mailbox = await db.mailbox.findFirst({
    where: { id: input.mailboxId, teamId: input.teamId, enabled: true },
    select: { id: true, address: true, storeAccountId: true, storeCredentialCiphertext: true },
  });
  if (!mailbox?.storeAccountId || !mailbox.storeCredentialCiphertext) {
    throw new Error("MAILBOX_STORE_NOT_CONFIGURED");
  }

  const client = new StalwartJmapClient(
    decryptMailboxCredential(mailbox.storeCredentialCiphertext),
    baseUrl,
  );
  const session = await client.session();
  const accountId = session.primaryAccounts?.["urn:ietf:params:jmap:mail"] as string | undefined;
  if (!accountId || accountId !== mailbox.storeAccountId) {
    throw new Error("MAILBOX_STORE_IDENTITY_MISMATCH");
  }

  const mailboxes = jmapMethodResult(
    await client.call(["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"], [[
      "Mailbox/get",
      { accountId, ids: null, properties: ["id", "role"] },
      "inbound-mailboxes",
    ]]),
    "inbound-mailboxes",
  ).list as Array<{ id: string; role?: string }> | undefined;
  const inbox = mailboxes?.find((candidate) => candidate.role === "inbox");
  if (!inbox) throw new Error("MAILBOX_INBOX_NOT_FOUND");

  const messageId = stableMessageId(input);
  const existing = await client.findEmailByMessageId(accountId, inbox.id, messageId);
  if (existing) return { status: "ALREADY_DELIVERED" as const, storeEmailId: existing };

  const blobId = await client.uploadBlob(
    accountId,
    Buffer.from(input.raw, "utf8"),
    "message/rfc822",
  );
  const imported = await client.importEmail(accountId, blobId, { [inbox.id]: true });
  const created = (imported.created as Record<string, { id?: string }> | undefined)?.importedEmail;
  return { status: "DELIVERED" as const, storeEmailId: created?.id ?? null, mailboxId: mailbox.id };
}
