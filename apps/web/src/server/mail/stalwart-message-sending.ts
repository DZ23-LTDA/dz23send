import { env } from "~/env";
import { createHash } from "node:crypto";
import { decryptMailboxCredential } from "./mailbox-store-crypto";
import { jmapMethodResult, StalwartJmapClient } from "./stalwart-jmap";
import { StalwartJmapError } from "./stalwart-jmap";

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

function headerValue(value: string) {
  if (/[\r\n]/.test(value)) throw new Error("Header contains a line break");
  if (/^[\x20-\x7e]*$/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

function mimeTypeValue(value: string) {
  if (!/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(value)) {
    throw new Error("Invalid attachment MIME type");
  }
  return value;
}

function base64Lines(bytes: Buffer) {
  const encoded = bytes.toString("base64");
  return encoded.match(/.{1,76}/g)?.join("\r\n") ?? "";
}

function mimeFilename(value: string) {
  if (/[\r\n]/.test(value)) throw new Error("Filename contains a line break");
  return value.replace(/[^\x20-\x7e]|["\\]/g, "_").slice(0, 255) || "attachment";
}

function mimeMessage(input: {
  messageId: string;
  from: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  text?: string;
  html?: string;
  inReplyTo?: string[] | null;
  attachments: SentAttachment[];
}) {
  if ([input.from, ...input.to, ...(input.cc ?? []), ...(input.bcc ?? [])].some((value) => /[\r\n]/.test(value))) {
    throw new Error("Address contains a line break");
  }
  const seed = createHash("sha256").update(input.messageId).digest("hex").slice(0, 24);
  const alternativeBoundary = `=_dz23_alt_${seed}`;
  const mixedBoundary = `=_dz23_mix_${seed}`;
  const filenames = new Map(
    input.attachments.map((attachment) => [attachment.filename, mimeFilename(attachment.filename)]),
  );
  const plain = input.text ?? "";
  const headers = [
    `From: ${input.from}`,
    `To: ${input.to.join(", ")}`,
    ...(input.cc?.length ? [`Cc: ${input.cc.join(", ")}`] : []),
    ...(input.bcc?.length ? [`Bcc: ${input.bcc.join(", ")}`] : []),
    `Subject: ${headerValue(input.subject)}`,
    `Message-ID: <${input.messageId}>`,
    ...(input.inReplyTo?.length ? [`In-Reply-To: ${input.inReplyTo.join(" ")}`] : []),
    "MIME-Version: 1.0",
  ];
  const textPart = [
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    plain,
  ].join("\r\n");
  const body = input.html
    ? [
        `Content-Type: multipart/alternative; boundary="${alternativeBoundary}"`,
        "",
        `--${alternativeBoundary}`,
        textPart,
        `--${alternativeBoundary}`,
        "Content-Type: text/html; charset=UTF-8",
        "Content-Transfer-Encoding: 8bit",
        "",
        input.html,
        `--${alternativeBoundary}--`,
      ].join("\r\n")
    : textPart;
  const fullBody = input.attachments.length
    ? [
        `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
        "",
        `--${mixedBoundary}`,
        body,
        ...input.attachments.flatMap((attachment) => [
          `--${mixedBoundary}`,
          `Content-Type: ${mimeTypeValue(attachment.mimeType)}; name="${filenames.get(attachment.filename)}"`,
          `Content-Disposition: attachment; filename="${filenames.get(attachment.filename)}"`,
          "Content-Transfer-Encoding: base64",
          "",
          base64Lines(attachment.bytes),
        ]),
        `--${mixedBoundary}--`,
      ].join("\r\n")
    : body;
  return Buffer.from(`${headers.join("\r\n")}\r\n\r\n${fullBody}\r\n`, "utf8");
}

export async function appendStalwartSentMessage(input: {
  mailbox: MailboxIdentity;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  idempotencyKey: string;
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

  for (const attachment of input.attachments) {
    if (attachment.bytes.length > MAX_MAILBOX_ATTACHMENT_BYTES) {
      throw new Error("Attachment exceeds the Stalwart size limit");
    }
  }
  const messageId = `dz23-${createHash("sha256").update(input.idempotencyKey).digest("hex").slice(0, 32)}@${env.STALWART_DEFAULT_DOMAIN ?? "dz23.local"}`;
  const existing = await client.findEmailByMessageId(
    input.mailbox.storeAccountId,
    sentMailbox.id,
    messageId,
  );
  if (existing) return { emailId: existing };
  const state = await client.emailState(input.mailbox.storeAccountId);
  const raw = mimeMessage({
    messageId,
    from: input.mailbox.address,
    to: input.to.map((item) => address(item).email),
    cc: (input.cc ?? []).map((item) => address(item).email),
    bcc: (input.bcc ?? []).map((item) => address(item).email),
    subject: input.subject,
    text: input.text,
    html: input.html,
    inReplyTo: input.inReplyTo,
    attachments: input.attachments,
  });
  const blobId = await client.uploadBlob(input.mailbox.storeAccountId, raw, "message/rfc822");
  let imported;
  try {
    imported = await client.importEmail(
      input.mailbox.storeAccountId,
      blobId,
      { [sentMailbox.id]: true },
      { "$seen": true },
      state,
    );
  } catch (error) {
    if (!(error instanceof StalwartJmapError)) throw error;
    const raced = await client.findEmailByMessageId(
      input.mailbox.storeAccountId,
      sentMailbox.id,
      messageId,
    );
    if (raced) return { emailId: raced };
    throw error;
  }
  const created = (imported.created as Record<string, { id?: string }> | undefined)?.importedEmail;
  const duplicate = (imported.notCreated as Record<string, { type?: string; existingId?: string }> | undefined)?.importedEmail;
  const emailId = created?.id ?? (duplicate?.type === "alreadyExists" ? duplicate.existingId : undefined);
  if (!emailId) throw new Error("Stalwart did not return an imported SENT email id");
  return { emailId };
}
