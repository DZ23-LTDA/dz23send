import { createDecipheriv, createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const address = process.env.E2E_MAILBOX_ADDRESS ?? "alice@probe.example.test";
const subject = process.env.E2E_MESSAGE_SUBJECT ?? "Mensagem recebida via Stalwart";

function decryptMailboxCredential(value) {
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

async function jmap(url, credential, methodCalls, using) {
  const auth = Buffer.from(credential).toString("base64");
  const response = await fetch(url, {
    method: "POST",
    headers: {
      authorization: `Basic ${auth}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ using, methodCalls }),
  });
  if (!response.ok) throw new Error(`JMAP HTTP ${response.status}`);
  return response.json();
}

try {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  const mailbox = await db.mailbox.findFirst({
    where: { address, enabled: true },
    select: { storeAccountId: true, storeCredentialCiphertext: true },
  });
  if (!mailbox?.storeAccountId || !mailbox.storeCredentialCiphertext) {
    throw new Error("Mailbox has no persisted Stalwart identity");
  }
  const credential = decryptMailboxCredential(mailbox.storeCredentialCiphertext);
  const baseUrl = process.env.STALWART_URL ?? "https://127.0.0.1:18445";
  const using = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"];
  const sessionResponse = await fetch(`${baseUrl}/jmap/session`, {
    headers: { authorization: `Basic ${Buffer.from(credential).toString("base64")}` },
  });
  if (!sessionResponse.ok) throw new Error(`JMAP session HTTP ${sessionResponse.status}`);
  const session = await sessionResponse.json();
  const accountId = session.primaryAccounts["urn:ietf:params:jmap:mail"];
  const mailboxResult = await jmap(
    `${baseUrl}/jmap/`,
    credential,
    [["Mailbox/get", { accountId, ids: null, properties: ["id", "role"] }, "m1"]],
    using,
  );
  const inbox = mailboxResult.methodResponses[0][1].list.find(
    (item) => item.role === "inbox",
  );
  if (!inbox) throw new Error("Stalwart INBOX not found");
  const result = await jmap(
    `${baseUrl}/jmap/`,
    credential,
    [[
      "Email/set",
      {
        accountId,
        create: {
          e2e: {
            mailboxIds: { [inbox.id]: true },
            keywords: {},
            from: [{ email: "sender@fixture.test" }],
            to: [{ email: address }],
            subject,
            bodyStructure: { type: "text/plain", partId: "1" },
            bodyValues: { "1": { value: "Mensagem sintética inserida no Stalwart." } },
          },
        },
      },
      "e2e-create",
    ]],
    using,
  );
  const created = result.methodResponses[0][1].created?.e2e;
  if (!created?.id) throw new Error("Stalwart did not create the E2E message");
  console.log(JSON.stringify({ accountIdPresent: Boolean(accountId), emailIdPresent: true, subject }));
} finally {
  await db.$disconnect();
}
