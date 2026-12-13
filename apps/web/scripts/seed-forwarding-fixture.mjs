import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
try {
  const team = await db.team.create({ data: { name: "Forwarding E2E Fixture" } });
  const destination = await db.forwardingDestination.create({
    data: { teamId: team.id, email: "sink@forward.test", verifiedAt: new Date() },
  });
  const alias = await db.alias.create({
    data: {
      teamId: team.id,
      address: "inbox@example.test",
      destinations: { create: { destinationId: destination.id } },
    },
  });
  console.log(JSON.stringify({ teamId: team.id, alias: alias.address, destinationId: destination.id }));
} finally {
  await db.$disconnect();
}
