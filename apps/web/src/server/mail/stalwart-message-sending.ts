import { env } from "~/env";
import { decryptMailboxCredential } from "./mailbox-store-crypto";
import { jmapMethodResult, StalwartJmapClient } from "./stalwart-jmap";

const MAX_MAILBOX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

type SentAttachment = {
  filename: string;
  mimeType: string;
  bytes: Buffer;
};

type MailboxIdentity = {
  address: string;
  storeAccountId: string | null;
  storeCredentialCiphertext: string | null;
};

function address(value: string) {
  const match = value.match(/^\s*(?:.*?\s*<)?([^<>\s]+@[^<>\s]+)>?\s*$/);
  return { email: match?.[1] ?? value.trim() };
}

export async function appendStalwartSentMessage(input: {
  mailbox: MailboxIdentity;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  text?: string;
  html?: string;
  inReplyTo?: string[] | null;
  attachments: SentAttachment[];
}) {
  if (env.DZ23_MAILBOX_STORE !== "stalwart") return null;
  if (!input.mailbox.storeAccountId || !input.mailbox.storeCredentialCiphertext) {
    throw new Error("Stalwart mailbox identity is incomplete");
  }

  const client = new StalwartJmapClient(
    decryptMailboxCredential(input.mailbox.storeCredentialCiphertext),
  );
  const using = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"];
  const mailboxes = jmapMethodResult(
    await client.call(using, [
      [
        "Mailbox/get",
        { accountId: input.mailbox.storeAccountId, ids: null, properties: ["id", "role"] },
        "sent-mailboxes",
      ],
    ]),
    "sent-mailboxes",
  );
  const sentMailbox = (mailboxes.list as Array<{ id: string; role?: string }> | undefined)?.find(
    (item) => item.role === "sent",
  );
  if (!sentMailbox) throw new Error("Stalwart SENT mailbox was not found");

  const bodyValues: Record<string, { value: string }> = {};
  const text = input.text ?? "";
  const textPart = input.html
    ? { type: "multipart/alternative", subParts: [
        { type: "text/plain", partId: "1.1" },
        { type: "text/html", partId: "1.2" },
      ] }
    : { type: "text/plain", partId: "1" };
  bodyValues[input.html ? "1.1" : "1"] = { value: text };
  if (input.html) bodyValues["1.2"] = { value: input.html };

  const uploaded = [] as Array<Record<string, unknown>>;
  for (const attachment of input.attachments) {
    if (attachment.bytes.length > MAX_MAILBOX_ATTACHMENT_BYTES) {
      throw new Error("Attachment exceeds the Stalwart size limit");
    }
    const blobId = await client.uploadBlob(
      input.mailbox.storeAccountId,
      attachment.bytes,
      attachment.mimeType,
    );
    uploaded.push({
      type: attachment.mimeType,
      name: attachment.filename,
      disposition: "attachment",
      blobId,
      size: attachment.bytes.length,
    });
  }

  const bodyStructure = uploaded.length
    ? { type: "multipart/mixed", subParts: [textPart, ...uploaded] }
    : textPart;
  const created = await client.createEmail(input.mailbox.storeAccountId, {
    mailboxIds: { [sentMailbox.id]: true },
    keywords: { "$seen": true },
    from: [address(input.mailbox.address)],
    to: input.to.map(address),
    cc: (input.cc ?? []).map(address),
    bcc: (input.bcc ?? []).map(address),
    subject: input.subject,
    ...(input.inReplyTo ? { inReplyTo: input.inReplyTo } : {}),
    bodyStructure,
    bodyValues,
  });
  const emailId = (created.created as Record<string, { id?: string }> | undefined)?.newEmail?.id;
  return emailId ? { emailId } : null;
}
