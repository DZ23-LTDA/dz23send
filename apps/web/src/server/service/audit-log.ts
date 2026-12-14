import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "~/server/db";

export type AuditLogInput = {
  teamId: number;
  actorUserId?: number;
  action: string;
  resourceType: string;
  resourceId?: string;
  details?: Prisma.InputJsonValue;
  before?: Prisma.InputJsonValue | null;
  after?: Prisma.InputJsonValue | null;
};

type AuditDb = Prisma.TransactionClient;
const MAX_AUDIT_EXPORT_ROWS = 10_000;

export function auditLogCanonicalPayload(input: {
  teamId: number;
  actorUserId: number | null;
  sequence: bigint;
  action: string;
  resourceType: string;
  resourceId: string | null;
  details: Prisma.InputJsonValue | null;
  before?: Prisma.InputJsonValue | null;
  after?: Prisma.InputJsonValue | null;
  previousHash: string | null;
  createdAt: Date;
}) {
  const payload: Record<string, unknown> = {
    action: input.action,
    actorUserId: input.actorUserId,
    createdAt: input.createdAt.toISOString(),
    details: input.details,
    previousHash: input.previousHash,
    resourceId: input.resourceId,
    resourceType: input.resourceType,
    sequence: input.sequence.toString(),
    teamId: input.teamId,
  };
  // Keep the canonical payload byte-compatible with rows written before the
  // snapshot columns existed. New non-null snapshots are committed to the
  // hash and therefore cannot be edited without breaking verification.
  if (input.before != null || input.after != null) {
    payload.before = input.before ?? null;
    payload.after = input.after ?? null;
  }
  return JSON.stringify(payload);
}

export function computeAuditLogHash(payload: string) {
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

export type AuditLogVerificationRow = {
  teamId: number;
  actorUserId: number | null;
  sequence: bigint;
  action: string;
  resourceType: string;
  resourceId: string | null;
  details: Prisma.InputJsonValue | null;
  before?: Prisma.InputJsonValue | null;
  after?: Prisma.InputJsonValue | null;
  previousHash: string | null;
  hash: string;
  createdAt: Date;
};

export type AuditLogVerification =
  | { valid: true }
  | { valid: false; index: number; reason: "TEAM_MISMATCH" | "SEQUENCE_GAP" | "PREVIOUS_HASH_MISMATCH" | "HASH_MISMATCH" };

/**
 * Verifies a tenant's append-only audit rows in sequence order. This is kept
 * pure so it can be used by an export verifier, a periodic integrity job, or
 * an incident-response tool without opening a second database transaction.
 */
export function verifyAuditLogChain(
  rows: ReadonlyArray<AuditLogVerificationRow>,
): AuditLogVerification {
  let previous: AuditLogVerificationRow | undefined;
  for (const [index, row] of rows.entries()) {
    if (previous && row.teamId !== previous.teamId) {
      return { valid: false, index, reason: "TEAM_MISMATCH" };
    }
    const expectedSequence = BigInt(index + 1);
    if (row.sequence !== expectedSequence) {
      return { valid: false, index, reason: "SEQUENCE_GAP" };
    }
    const expectedPreviousHash = previous?.hash ?? null;
    if (row.previousHash !== expectedPreviousHash) {
      return { valid: false, index, reason: "PREVIOUS_HASH_MISMATCH" };
    }
    const expectedHash = computeAuditLogHash(
      auditLogCanonicalPayload({
        teamId: row.teamId,
        actorUserId: row.actorUserId,
        sequence: row.sequence,
        action: row.action,
        resourceType: row.resourceType,
        resourceId: row.resourceId,
        details: row.details,
        before: row.before,
        after: row.after,
        previousHash: row.previousHash,
        createdAt: row.createdAt,
      }),
    );
    if (row.hash !== expectedHash) {
      return { valid: false, index, reason: "HASH_MISMATCH" };
    }
    previous = row;
  }
  return { valid: true };
}

export type AuditLogExportEntry = {
  id: string;
  teamId: number;
  actorUserId: number | null;
  sequence: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  details: Prisma.JsonValue | null;
  before: Prisma.JsonValue | null;
  after: Prisma.JsonValue | null;
  previousHash: string | null;
  hash: string;
  createdAt: string;
};

export function buildAuditLogExport(
  rows: ReadonlyArray<AuditLogVerificationRow & { id: string }>,
) {
  const integrity = verifyAuditLogChain(rows);
  if (!integrity.valid) throw new Error(`AUDIT_LOG_INTEGRITY_FAILURE:${integrity.reason}`);
  return {
    format: "dz23-audit-v1" as const,
    teamId: rows[0]?.teamId ?? null,
    integrity,
    entries: rows.map<AuditLogExportEntry>((row) => ({
      id: row.id,
      teamId: row.teamId,
      actorUserId: row.actorUserId,
      sequence: row.sequence.toString(),
      action: row.action,
      resourceType: row.resourceType,
      resourceId: row.resourceId,
      details: row.details as Prisma.JsonValue | null,
      before: (row.before ?? null) as Prisma.JsonValue | null,
      after: (row.after ?? null) as Prisma.JsonValue | null,
      previousHash: row.previousHash,
      hash: row.hash,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}

type AuditExportStore = {
  auditLog: {
    count(args: { where: { teamId: number } }): Promise<number>;
    findMany(args: {
      where: { teamId: number };
      orderBy: { sequence: "asc" };
      select: Record<string, boolean>;
    }): Promise<ReadonlyArray<AuditLogVerificationRow & { id: string }>>;
  };
};

export async function exportAuditLog(
  teamId: number,
  store: AuditExportStore = db as unknown as AuditExportStore,
) {
  const count = await store.auditLog.count({ where: { teamId } });
  if (count > MAX_AUDIT_EXPORT_ROWS) throw new Error("AUDIT_LOG_EXPORT_TOO_LARGE");
  const rows = await store.auditLog.findMany({
    where: { teamId },
    orderBy: { sequence: "asc" },
    select: {
      id: true,
      teamId: true,
      actorUserId: true,
      sequence: true,
      action: true,
      resourceType: true,
      resourceId: true,
      details: true,
      before: true,
      after: true,
      previousHash: true,
      hash: true,
      createdAt: true,
    },
  });
  return buildAuditLogExport(rows);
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
  const before = input.before ?? null;
  const after = input.after ?? null;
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
      before,
      after,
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
      before: before ?? undefined,
      after: after ?? undefined,
      previousHash,
      hash,
      createdAt,
    },
  });
}
