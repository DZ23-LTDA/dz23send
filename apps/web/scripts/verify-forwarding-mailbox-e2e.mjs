import { createDecipheriv, createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const address = process.env.E2E_MAILBOX_ADDRESS ?? "inbox@example.test";
const messageId = process.env.E2E_MESSAGE_ID ?? "<dz23-forwarding-e2e@fixture.test>";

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

async function jmap(baseUrl, credential, methodCalls) {
  const response = await fetch(`${baseUrl}/jmap/`, {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(credential).toString("base64")}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      using: ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"],
      methodCalls,
    }),
  });
  if (!response.ok) throw new Error(`Stalwart JMAP HTTP ${response.status}`);
  return response.json();
}

try {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  const mailbox = await db.mailbox.findFirst({
    where: { address, enabled: true },
    select: { storeAccountId: true, storeCredentialCiphertext: true },
  });
  if (!mailbox?.storeAccountId || !mailbox.storeCredentialCiphertext) {
    throw new Error("Dual-route mailbox is not provisioned");
  }
  const credential = decrypt(mailbox.storeCredentialCiphertext);
  const baseUrl = process.env.STALWART_URL ?? "https://127.0.0.1:18445";
  const sessionResponse = await fetch(`${baseUrl}/jmap/session`, {
    headers: { authorization: `Basic ${Buffer.from(credential).toString("base64")}` },
  });
  if (!sessionResponse.ok) throw new Error(`Stalwart session HTTP ${sessionResponse.status}`);
  const session = await sessionResponse.json();
  const accountId = session.primaryAccounts?.["urn:ietf:params:jmap:mail"];
  if (accountId !== mailbox.storeAccountId) throw new Error("Stalwart account identity mismatch");

  const mailboxResponse = await jmap(baseUrl, credential, [[
    "Mailbox/get",
    { accountId, ids: null, properties: ["id", "role"] },
    "mailboxes",
  ]]);
  const mailboxes = mailboxResponse.methodResponses?.find((entry) => entry[2] === "mailboxes")?.[1]?.list ?? [];
  const inbox = mailboxes.find((item) => item.role === "inbox");
  if (!inbox) throw new Error("Stalwart INBOX was not found");

  const queryResponse = await jmap(baseUrl, credential, [[
    "Email/query",
    { accountId, filter: { inMailbox: inbox.id }, limit: 100 },
    "query",
  ], [
    "Email/get",
    { accountId, properties: ["messageId", "subject"], ids: [] },
    "empty",
  ]]);
  const query = queryResponse.methodResponses?.find((entry) => entry[2] === "query")?.[1];
  const ids = query?.ids ?? [];
  let found = [];
  if (ids.length) {
    const getResponse = await jmap(baseUrl, credential, [[
      "Email/get",
      { accountId, ids, properties: ["messageId", "subject"] },
      "messages",
    ]]);
    found = getResponse.methodResponses?.find((entry) => entry[2] === "messages")?.[1]?.list
      ?.filter((item) => item.messageId?.some((value) => value.replace(/^<|>$/g, "") === messageId.replace(/^<|>$/g, ""))) ?? [];
  }
  console.log(JSON.stringify({
    mailboxAddress: address,
    inboxPresent: true,
    matchingMessages: found.length,
    exactlyOneMatchingMessage: found.length === 1,
    subject: found[0]?.subject ?? null,
  }));
  if (found.length !== 1) process.exitCode = 1;
} finally {
  await db.$disconnect();
}
