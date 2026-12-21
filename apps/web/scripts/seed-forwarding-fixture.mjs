import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
if (process.env.STALWART_INSECURE_TLS === "true") {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
}

function encryptMailboxCredential(value) {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret)
    throw new Error("NEXTAUTH_SECRET is required for mailbox fixture");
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

async function jmap(baseUrl, credential, methodCalls, using) {
  const response = await fetch(`${baseUrl}/jmap/`, {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(credential).toString("base64")}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ using, methodCalls }),
  });
  if (!response.ok) throw new Error(`Stalwart JMAP HTTP ${response.status}`);
  const payload = await response.json();
  const result = payload.methodResponses?.find(
    (entry) => entry[2] === "fixture",
  );
  if (!result || result[0] === "error")
    throw new Error("Stalwart fixture provisioning failed");
  return result[1];
}

async function provisionMailbox(address) {
  const baseUrl = process.env.STALWART_URL;
  const adminUser = process.env.STALWART_ADMIN_USER;
  const adminPassword = process.env.STALWART_ADMIN_PASSWORD;
  if (!baseUrl || !adminUser || !adminPassword) {
    throw new Error(
      "Stalwart admin environment is required for the dual-route fixture",
    );
  }
  const adminCredential = `${adminUser}:${adminPassword}`;
  const using = ["urn:ietf:params:jmap:core", "urn:stalwart:jmap"];
  const domain = address.slice(address.lastIndexOf("@") + 1);
  const localPart = address.slice(0, address.lastIndexOf("@"));
  const domains = await jmap(
    baseUrl,
    adminCredential,
    [["x:Domain/get", { ids: null }, "fixture"]],
    using,
  );
  let domainId = domains.list?.find(
    (item) => item.name.toLowerCase() === domain.toLowerCase(),
  )?.id;
  if (!domainId) {
    const createdDomain = await jmap(
      baseUrl,
      adminCredential,
      [
        [
          "x:Domain/set",
          {
            create: {
              newDomain: {
                aliases: {},
                certificateManagement: { "@type": "Manual" },
                dnsManagement: { "@type": "Manual" },
                name: domain,
                subAddressing: { "@type": "Enabled" },
              },
            },
          },
          "fixture",
        ],
      ],
      using,
    );
    domainId = createdDomain.created?.newDomain?.id;
  }
  if (!domainId) throw new Error("Stalwart fixture domain was not provisioned");
  const password = randomBytes(32).toString("base64url");
  const account = await jmap(
    baseUrl,
    adminCredential,
    [
      [
        "x:Account/set",
        {
          create: {
            newAccount: {
              "@type": "User",
              aliases: {},
              credentials: { 0: { "@type": "Password", secret: password } },
              domainId,
              encryptionAtRest: { "@type": "Disabled" },
              memberGroupIds: {},
              name: localPart,
              permissions: { "@type": "Inherit" },
              quotas: { maxDiskQuota: 1073741824 },
              roles: { "@type": "User" },
            },
          },
        },
        "fixture",
      ],
    ],
    using,
  );
  const accountId = account.created?.newAccount?.id;
  if (!accountId)
    throw new Error("Stalwart fixture account was not provisioned");
  return {
    accountId,
    credentialCiphertext: encryptMailboxCredential(`${address}:${password}`),
  };
}

try {
  const team = await db.team.create({
    data: { name: "Forwarding E2E Fixture" },
  });
  if (process.env.FORWARDING_LOOP_FIXTURE === "true") {
    const destinationA = await db.forwardingDestination.create({
      data: {
        teamId: team.id,
        email: "next@example.test",
        verifiedAt: new Date(),
      },
    });
    const destinationB = await db.forwardingDestination.create({
      data: {
        teamId: team.id,
        email: "inbox@example.test",
        verifiedAt: new Date(),
      },
    });
    const aliasA = await db.alias.create({
      data: {
        teamId: team.id,
        address: "inbox@example.test",
        destinations: { create: { destinationId: destinationA.id } },
      },
    });
    const aliasB = await db.alias.create({
      data: {
        teamId: team.id,
        address: "next@example.test",
        destinations: { create: { destinationId: destinationB.id } },
      },
    });
    console.log(
      JSON.stringify({
        teamId: team.id,
        loop: true,
        aliasA: aliasA.address,
        aliasB: aliasB.address,
        destinationAId: destinationA.id,
        destinationBId: destinationB.id,
        mailboxId: null,
      }),
    );
    await db.$disconnect();
    process.exit(0);
  }
  const destination = await db.forwardingDestination.create({
    data: {
      teamId: team.id,
      email: "sink@forward.test",
      verifiedAt: new Date(),
    },
  });
  const alias = await db.alias.create({
    data: {
      teamId: team.id,
      address: "inbox@example.test",
      destinations: { create: { destinationId: destination.id } },
    },
  });
  const mailboxAddress = "inbox@example.test";
  const store = await provisionMailbox(mailboxAddress);
  const mailbox = await db.mailbox.create({
    data: {
      teamId: team.id,
      address: mailboxAddress,
      displayName: "Forwarding E2E mailbox",
      storeAccountId: store.accountId,
      storeCredentialCiphertext: store.credentialCiphertext,
      storeProvisionedAt: new Date(),
    },
  });
  console.log(
    JSON.stringify({
      teamId: team.id,
      alias: alias.address,
      destinationId: destination.id,
      mailboxId: mailbox.id,
    }),
  );
} finally {
  await db.$disconnect();
}
