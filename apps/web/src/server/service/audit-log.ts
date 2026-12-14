import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";

export type AuditLogInput = {
  teamId: number;
  actorUserId?: number;
  action: string;
  resourceType: string;
  resourceId?: string;
  details?: Prisma.InputJsonValue;
};

type AuditDb = Prisma.TransactionClient;

export function auditLogCanonicalPayload(input: {
  teamId: number;
  actorUserId: number | null;
  sequence: bigint;
  action: string;
  resourceType: string;
  resourceId: string | null;
  details: Prisma.InputJsonValue | null;
  previousHash: string | null;
  createdAt: Date;
}) {
  return JSON.stringify({
    action: input.action,
    actorUserId: input.actorUserId,
    createdAt: input.createdAt.toISOString(),
    details: input.details,
    previousHash: input.previousHash,
    resourceId: input.resourceId,
    resourceType: input.resourceType,
    sequence: input.sequence.toString(),
    teamId: input.teamId,
  });
}

export function computeAuditLogHash(payload: string) {
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

export async function appendAuditLog(db: AuditDb, input: AuditLogInput) {
  // Serialize the sequence and predecessor lookup per tenant. PostgreSQL
  // releases this advisory lock automatically at transaction end.
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`dz23:audit:${input.teamId}`}))`;

  const previous = await db.auditLog.findFirst({
    where: { teamId: input.teamId },
    orderBy: { sequence: "desc" },
    select: { hash: true, sequence: true },
  });
  const sequence = (previous?.sequence ?? 0n) + 1n;
  const createdAt = new Date();
  const actorUserId = input.actorUserId ?? null;
  const resourceId = input.resourceId ?? null;
  const details = input.details ?? null;
  const previousHash = previous?.hash ?? null;
  const hash = computeAuditLogHash(
    auditLogCanonicalPayload({
      teamId: input.teamId,
      actorUserId,
      sequence,
      action: input.action,
      resourceType: input.resourceType,
      resourceId,
      details,
      previousHash,
      createdAt,
    }),
  );

  return db.auditLog.create({
    data: {
      teamId: input.teamId,
      actorUserId,
      sequence,
      action: input.action,
      resourceType: input.resourceType,
      resourceId,
      details: details ?? undefined,
      previousHash,
      hash,
      createdAt,
    },
  });
}
