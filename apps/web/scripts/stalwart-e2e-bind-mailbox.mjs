import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

function encryptMailboxCredential(value) {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("NEXTAUTH_SECRET is required for mailbox fixture");
  const iv = randomBytes(12);
  const cipher = createCipheriv(
    "aes-256-gcm",
    createHash("sha256").update(secret).digest(),
    iv,
  );
  const ciphertext = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), ciphertext]
    .map((part) => part.toString("base64url"))
    .join(".");
}

const address = process.env.E2E_STALWART_MAILBOX_ADDRESS ?? "alice@probe.example.test";
const password = process.env.DZ23_STALWART_USER_PASSWORD;
const baseUrl = process.env.STALWART_URL ?? "https://127.0.0.1:18445";

if (!password) {
  throw new Error("DZ23_STALWART_USER_PASSWORD is required for mailbox binding");
}
if (process.env.STALWART_INSECURE_TLS === "true") {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
}

try {
  const mailbox = await db.mailbox.findFirst({
    where: { address },
    select: { id: true },
  });
  if (!mailbox) throw new Error(`Seeded mailbox was not found: ${address}`);

  const credential = `${address}:${password}`;
  const response = await fetch(`${baseUrl}/jmap/session`, {
    headers: {
      authorization: `Basic ${Buffer.from(credential).toString("base64")}`,
    },
  });
  if (!response.ok) {
    throw new Error(`Stalwart user session HTTP ${response.status}`);
  }
  const session = await response.json();
  const accountId = session.primaryAccounts?.["urn:ietf:params:jmap:mail"];
  if (typeof accountId !== "string" || accountId.length === 0) {
    throw new Error("Stalwart user session did not return a mail account id");
  }

  await db.mailbox.update({
    where: { id: mailbox.id },
    data: {
      storeAccountId: accountId,
      storeCredentialCiphertext: encryptMailboxCredential(credential),
      storeProvisionedAt: new Date(),
    },
  });

  // Do not print the credential or its ciphertext. The account id is a local
  // fixture identifier and is enough to make the evidence auditable.
  console.log(JSON.stringify({
    mailboxBound: true,
    mailboxId: mailbox.id,
    storeAccountIdPresent: true,
  }));
} finally {
  await db.$disconnect();
}
