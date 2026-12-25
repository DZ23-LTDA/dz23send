import {
  DomainStatus,
  MailboxFolder,
  PrismaClient,
  ProductModule,
  Role,
} from "@prisma/client";

const db = new PrismaClient();
const messageCount = Number.parseInt(
  process.env.DZ23_FIXTURE_MESSAGES ?? "10000",
  10,
);
const fixtureTag = process.env.DZ23_FIXTURE_TAG ?? "tst001";

if (
  !Number.isInteger(messageCount) ||
  messageCount < 1 ||
  messageCount > 10000
) {
  throw new Error(
    "DZ23_FIXTURE_MESSAGES must be an integer between 1 and 10000",
  );
}

async function createTenant(index) {
  const suffix = `${fixtureTag}-${index}`;
  const email = `owner-${suffix}@fixture.test`;
  const address = `mailbox-${suffix}@fixture.test`;
  const team = await db.team.create({
    data: {
      name: `DZ23 TST-001 ${suffix}`,
      freePlanAllowed: true,
      teamUsers: {
        create: {
          role: Role.ADMIN,
          user: {
            create: {
              email,
              name: `TST-001 Owner ${index}`,
              isBetaUser: true,
              isWaitlisted: false,
            },
          },
        },
      },
    },
  });

  await db.teamModuleEntitlement.createMany({
    data: Object.values(ProductModule).map((module) => ({
      teamId: team.id,
      module,
      enabled: true,
    })),
  });

  await db.domain.create({
    data: {
      name: `tenant${index}.${fixtureTag}.test`,
      teamId: team.id,
      status: DomainStatus.SUCCESS,
      publicKey: `fixture-public-key-${index}`,
      dkimSelector: `fixture-${index}`,
      dkimStatus: "SUCCESS",
    },
  });

  const mailbox = await db.mailbox.create({
    data: {
      teamId: team.id,
      address,
      displayName: `TST-001 mailbox ${index}`,
    },
  });

  const label = await db.mailboxLabel.create({
    data: { mailboxId: mailbox.id, name: "Fixture", color: "#2563eb" },
  });

  const batchSize = 500;
  for (let offset = 0; offset < messageCount; offset += batchSize) {
    const rows = Array.from(
      { length: Math.min(batchSize, messageCount - offset) },
      (_, batchIndex) => {
        const ordinal = offset + batchIndex + 1;
        const createdAt = new Date(Date.UTC(2026, 0, 1) + ordinal * 60_000);
        return {
          teamId: team.id,
          mailboxId: mailbox.id,
          messageId: `<${suffix}-${ordinal}@fixture.test>`,
          threadId: `${suffix}-thread-${Math.ceil(ordinal / 5)}`,
          folder: MailboxFolder.INBOX,
          from: `sender-${ordinal % 20}@origin.fixture.test`,
          to: [address],
          cc: [],
          bcc: [],
          subject: `TST-001 mensagem ${ordinal} ação informação`,
          text: `Conteúdo sintético ${ordinal} para busca pt-BR no tenant ${index}.`,
          searchText: `tst001 mensagem ${ordinal} acao informacao tenant ${index}`,
          html: `<p>Conteúdo sintético ${ordinal}</p>`,
          sizeBytes: 160,
          createdAt,
          updatedAt: createdAt,
        };
      },
    );
    await db.mailboxMessage.createMany({ data: rows });
  }

  await db.searchIndexState.create({
    data: {
      mailboxId: mailbox.id,
      teamId: team.id,
      status: "READY",
      indexedMessageCount: messageCount,
      lastIndexedAt: new Date(),
      cursor: `${suffix}-${messageCount}`,
    },
  });

  const firstMessages = await db.mailboxMessage.findMany({
    where: { mailboxId: mailbox.id },
    orderBy: { createdAt: "asc" },
    take: 5,
    select: { id: true },
  });
  await db.mailboxMessageLabel.createMany({
    data: firstMessages.map(({ id }) => ({
      messageId: id,
      labelId: label.id,
      mailboxId: mailbox.id,
    })),
  });

  return { teamId: team.id, mailboxId: mailbox.id, address, messageCount };
}

async function removePreviousFixture() {
  const teams = await db.team.findMany({
    where: { name: { startsWith: `DZ23 TST-001 ${fixtureTag}-` } },
    select: { id: true },
  });
  const fixtureUsers = await db.user.findMany({
    where: { email: { startsWith: `owner-${fixtureTag}-` } },
    select: { id: true },
  });
  if (teams.length > 0) {
    await db.team.deleteMany({
      where: { id: { in: teams.map(({ id }) => id) } },
    });
  }
  // TeamUser cascades when a team is removed, but User rows are intentionally
  // not deleted by that relation. Remove only the fixture's exact user scope
  // so rerunning the same tag remains idempotent without touching other data.
  if (fixtureUsers.length > 0) {
    await db.user.deleteMany({
      where: { id: { in: fixtureUsers.map(({ id }) => id) } },
    });
  }
}

try {
  await removePreviousFixture();
  const tenants = [await createTenant(1), await createTenant(2)];
  console.log(
    JSON.stringify({
      fixture: "TST-001",
      tenants,
      totalMessages: tenants.reduce(
        (total, tenant) => total + tenant.messageCount,
        0,
      ),
      syntheticOnly: true,
    }),
  );
} finally {
  await db.$disconnect();
}
