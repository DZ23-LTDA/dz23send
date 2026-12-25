import { DomainStatus, PrismaClient, ProductModule, Role } from "@prisma/client";

const db = new PrismaClient();
const email = "e2e-owner@fixture.test";
const sessionToken = "dz23-e2e-session-token";
// Keep the seeded mailbox on the same domain/account that the Stalwart
// provision probe creates. The harness binds this row to the real store
// identity after provisioning; using a different fixture domain makes the
// webmail flow silently fall back to an unbound PostgreSQL mailbox.
const mailboxAddress = "alice@probe.example.test";
const skipMailbox = process.env.E2E_SKIP_MAILBOX === "true";

async function main() {
  const previousUser = await db.user.findUnique({
    where: { email },
    select: { id: true, teamUsers: { select: { teamId: true } } },
  });

  if (previousUser) {
    await db.team.deleteMany({
      where: { id: { in: previousUser.teamUsers.map(({ teamId }) => teamId) } },
    });
    await db.user.delete({ where: { id: previousUser.id } });
  }

  const expires = new Date(Date.now() + 60 * 60 * 1000);
  const user = await db.user.create({
    data: {
      email,
      name: "DZ23 E2E Owner",
      isBetaUser: true,
      isWaitlisted: false,
    },
  });
  const team = await db.team.create({
    data: {
      name: "DZ23 E2E Fixture",
      freePlanAllowed: true,
    },
  });
  await db.teamUser.create({
    data: { userId: user.id, teamId: team.id, role: Role.ADMIN },
  });
  // This fixture exercises the paid module boundaries through the real UI.
  // Production tenants remain fail-closed until their own entitlements exist.
  await db.teamModuleEntitlement.createMany({
    data: Object.values(ProductModule).map((module) => ({
      teamId: team.id,
      module,
      enabled: true,
    })),
  });
  await db.domain.create({
    data: {
      name: "probe.example.test",
      teamId: team.id,
      status: DomainStatus.SUCCESS,
      publicKey: "fixture-public-key",
      dkimSelector: "dz23-fixture",
      dkimStatus: "SUCCESS",
    },
  });
  await db.session.create({
    data: { sessionToken, userId: user.id, expires },
  });
  await db.sesSetting.upsert({
    where: { region: "us-east-1" },
    update: {},
    create: {
      region: "us-east-1",
      idPrefix: "e2e-fixture",
      topic: "e2e-fixture-topic",
      callbackUrl: "http://127.0.0.1:3001/api/ses_callback",
      transactionalQuota: 50,
      sesEmailRateLimit: 1,
    },
  });
  let mailbox = null;
  if (!skipMailbox) {
    mailbox = await db.mailbox.create({
      data: {
        teamId: team.id,
        address: mailboxAddress,
        displayName: "Fixture principal",
      },
    });
    const label = await db.mailboxLabel.create({
      data: { mailboxId: mailbox.id, name: "Cliente", color: "#2563eb" },
    });
    const message = await db.mailboxMessage.create({
      data: {
        mailboxId: mailbox.id,
        teamId: team.id,
        messageId: "<e2e-message-1@fixture.test>",
        threadId: "cmj8h3x9w0000e2e1thread1",
        folder: "INBOX",
        from: "alice@fixture.test",
        to: [mailboxAddress],
        cc: [],
        bcc: [],
        subject: "Mensagem de teste DZ23SEND",
        text: "Conteúdo sintético para o ensaio autenticado.",
        html: "<p>Conteúdo sintético para o ensaio autenticado.</p>",
        sizeBytes: 64,
      },
    });
    await db.mailboxMessageLabel.create({
      data: { messageId: message.id, labelId: label.id, mailboxId: mailbox.id },
    });
  }

  console.log(
    JSON.stringify({
      baseUrl: process.env.NEXTAUTH_URL ?? "http://127.0.0.1:3001",
      mailboxId: mailbox?.id ?? null,
      sessionCookie: "next-auth.session-token",
      sessionToken,
      userId: user.id,
      teamId: team.id,
    }),
  );
}

try {
  await main();
} finally {
  await db.$disconnect();
}
