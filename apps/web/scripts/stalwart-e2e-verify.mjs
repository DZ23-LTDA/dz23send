import { createDecipheriv, createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const subject = process.env.E2E_MESSAGE_SUBJECT ?? "Mensagem recebida via Stalwart";
const labelName = process.env.E2E_LABEL_NAME;

function decrypt(value) {
  const [ivValue, tagValue, ciphertextValue] = value.split(".");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    createHash("sha256").update(process.env.NEXTAUTH_SECRET ?? "").digest(),
    Buffer.from(ivValue, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextValue, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

try {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  const message = await db.mailboxMessage.findFirst({
    where: { subject },
    select: {
      mailboxId: true,
      storeEmailId: true,
      storeMessageId: true,
      isStarred: true,
      labels: { select: { labelId: true } },
      mailbox: { select: { storeCredentialCiphertext: true } },
    },
  });
  if (!message?.storeEmailId || !message.mailbox.storeCredentialCiphertext) {
    throw new Error("Projected Stalwart message identity is missing");
  }
  const credential = decrypt(message.mailbox.storeCredentialCiphertext);
  const baseUrl = process.env.STALWART_URL ?? "https://127.0.0.1:18445";
  const sessionResponse = await fetch(`${baseUrl}/jmap/session`, {
    headers: { authorization: `Basic ${Buffer.from(credential).toString("base64")}` },
  });
  if (!sessionResponse.ok) throw new Error(`JMAP session HTTP ${sessionResponse.status}`);
  const session = await sessionResponse.json();
  const accountId = session.primaryAccounts["urn:ietf:params:jmap:mail"];
  const response = await fetch(`${baseUrl}/jmap/`, {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(credential).toString("base64")}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      using: ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"],
      methodCalls: [[
        "Email/get",
        {
          accountId,
          ids: [message.storeEmailId],
          properties: ["keywords", "messageId", "subject"],
        },
        "verify",
      ]],
    }),
  });
  if (!response.ok) throw new Error(`JMAP HTTP ${response.status}`);
  const payload = await response.json();
  const item = payload.methodResponses[0][1].list?.[0];
  const label = labelName
    ? await db.mailboxLabel.findFirst({
        where: { mailboxId: message.mailboxId, name: labelName },
        select: { id: true },
      })
    : null;
  console.log(JSON.stringify({
    localStarred: message.isStarred,
    localLabelApplied: label
      ? message.labels.some(({ labelId }) => labelId === label.id)
      : null,
    remoteMessageFound: Boolean(item),
    remoteStarred: Boolean(item?.keywords?.$flagged),
    remoteLabelApplied: labelName && label
      ? Boolean(item?.keywords?.[`dz23-label-${label.id}`])
      : null,
    remoteMessageIdPresent: Boolean(item?.messageId),
    subject: item?.subject,
  }));
} finally {
  await db.$disconnect();
}
