import { db } from "~/server/db";

export async function recordOutboundUsage(teamId: number, idempotencyKey: string, emailId: string) {
  await db.$transaction(async (tx) => {
    await tx.usageEvent.upsert({
      where: { teamId_idempotencyKey: { teamId, idempotencyKey } },
      create: { teamId, idempotencyKey, operation: "outbound_email", units: 1 },
      update: {},
    });
    await tx.outboxEvent.upsert({
      where: { teamId_idempotencyKey: { teamId, idempotencyKey } },
      create: {
        teamId,
        idempotencyKey,
        kind: "email.accepted",
        payload: { emailId },
      },
      update: {},
    });
  });
}

export async function getOutboundUsage(teamId: number, since: Date) {
  const aggregate = await db.usageEvent.aggregate({
    where: { teamId, operation: "outbound_email", createdAt: { gte: since } },
    _sum: { units: true },
  });
  return { operation: "outbound_email", units: aggregate._sum.units ?? 0, since };
}
