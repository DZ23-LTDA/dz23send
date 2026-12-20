import { createHash } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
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
  createdAt?: Date;
};

type AuditDb = Prisma.TransactionClient | PrismaClient;
const MAX_AUDIT_EXPORT_ROWS = 10_000;

const AUDIT_REDACTED_KEYS = new Set([
  "authorization",
  "body",
  "content",
  "html",
  "internalpath",
  "privatekey",
  "raw",
  "searchtext",
  "signature",
  "text",
]);

function isAuditRedactedKey(key: string) {
  const normalized = key.replaceAll(/[_-]/g, "").toLowerCase();
  return (
    AUDIT_REDACTED_KEYS.has(normalized) ||
    normalized.includes("secret") ||
    normalized.includes("token") ||
    normalized.includes("password") ||
    normalized.includes("credential")
  );
}

/**
 * Audit records describe control-plane state, never message bodies or
 * credentials. Keep this boundary centralized so a new caller cannot
 * accidentally persist a sensitive snapshot.
 */
export function sanitizeAuditJson(
  value: Prisma.InputJsonValue | null | undefined,
): Prisma.InputJsonValue | null {
  if (value == null) return null;
  if (Array.isArray(value)) {
    return value.map((item) =>
      sanitizeAuditJson(item),
    ) as Prisma.InputJsonValue;
  }
  if (typeof value !== "object") return value;

  const result: Record<string, Prisma.InputJsonValue | null> = {};
  for (const [key, item] of Object.entries(value)) {
    if (isAuditRedactedKey(key)) continue;
    const sanitized = sanitizeAuditJson(item);
    result[key] = sanitized;
  }
  return result as Prisma.InputJsonValue;
}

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
  | {
      valid: false;
      index: number;
      reason:
        | "TEAM_MISMATCH"
        | "SEQUENCE_GAP"
        | "PREVIOUS_HASH_MISMATCH"
        | "HASH_MISMATCH";
    };

type AuditLogSegmentVerification =
  | { valid: true }
  | {
      valid: false;
      index: number;
      reason:
        | "TEAM_MISMATCH"
        | "SEQUENCE_GAP"
        | "PREVIOUS_HASH_MISMATCH"
        | "HASH_MISMATCH";
    };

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

function verifyAuditLogSegment(
  rows: ReadonlyArray<AuditLogVerificationRow>,
  firstSequence: bigint,
  previousHash: string | null,
): AuditLogSegmentVerification {
  let previous = previousHash;
  for (const [index, row] of rows.entries()) {
    const expectedSequence = firstSequence + BigInt(index);
    if (row.sequence !== expectedSequence) {
      return { valid: false, index, reason: "SEQUENCE_GAP" };
    }
    if (row.previousHash !== previous) {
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
    previous = row.hash;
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
  if (!integrity.valid)
    throw new Error(`AUDIT_LOG_INTEGRITY_FAILURE:${integrity.reason}`);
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
      where: { teamId: number; sequence?: { gte: bigint } };
      orderBy: { sequence: "asc" };
      take?: number;
      select: Record<string, boolean>;
    }): Promise<ReadonlyArray<AuditLogVerificationRow & { id: string }>>;
    findFirst?(args: {
      where: { teamId: number; sequence: bigint };
      select: Record<string, boolean>;
    }): Promise<(AuditLogVerificationRow & { id: string }) | null>;
  };
};

export async function exportAuditLog(
  teamId: number,
  store: AuditExportStore = db as unknown as AuditExportStore,
) {
  const count = await store.auditLog.count({ where: { teamId } });
  if (count > MAX_AUDIT_EXPORT_ROWS)
    throw new Error("AUDIT_LOG_EXPORT_TOO_LARGE");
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

export const DEFAULT_AUDIT_EXPORT_PAGE_SIZE = 1_000;

export type AuditLogExportPage = {
  format: "dz23-audit-v1";
  teamId: number | null;
  startSequence: string;
  endSequence: string | null;
  nextCursor: string | null;
  previousHash: string | null;
  integrity: { valid: true };
  entries: AuditLogExportEntry[];
};

export async function exportAuditLogPage(
  teamId: number,
  options: { cursor?: string | null; limit?: number } = {},
  store: AuditExportStore = db as unknown as AuditExportStore,
): Promise<AuditLogExportPage> {
  const limit = options.limit ?? DEFAULT_AUDIT_EXPORT_PAGE_SIZE;
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > DEFAULT_AUDIT_EXPORT_PAGE_SIZE
  ) {
    throw new Error("AUDIT_LOG_EXPORT_PAGE_SIZE_INVALID");
  }
  const firstSequence = options.cursor ? BigInt(options.cursor) : 1n;
  if (firstSequence < 1n) throw new Error("AUDIT_LOG_EXPORT_CURSOR_INVALID");

  const previous =
    firstSequence > 1n
      ? await store.auditLog.findFirst?.({
          where: { teamId, sequence: firstSequence - 1n },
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
        })
      : null;
  if (firstSequence > 1n && !store.auditLog.findFirst) {
    throw new Error("AUDIT_LOG_EXPORT_CURSOR_INVALID");
  }
  if (firstSequence > 1n && !previous)
    throw new Error("AUDIT_LOG_EXPORT_CURSOR_INVALID");

  const rows = await store.auditLog.findMany({
    where: { teamId, sequence: { gte: firstSequence } },
    orderBy: { sequence: "asc" },
    take: limit + 1,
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
  const pageRows = rows.slice(0, limit);
  const integrity = verifyAuditLogSegment(
    pageRows,
    firstSequence,
    previous?.hash ?? null,
  );
  if (!integrity.valid)
    throw new Error(`AUDIT_LOG_INTEGRITY_FAILURE:${integrity.reason}`);

  const endSequence = pageRows.at(-1)?.sequence ?? null;
  const nextCursor =
    rows.length > limit && endSequence ? (endSequence + 1n).toString() : null;
  return {
    format: "dz23-audit-v1",
    teamId: pageRows[0]?.teamId ?? previous?.teamId ?? rows[0]?.teamId ?? null,
    startSequence: firstSequence.toString(),
    endSequence: endSequence?.toString() ?? null,
    nextCursor,
    previousHash: previous?.hash ?? null,
    integrity: { valid: true },
    entries: pageRows.map((row) => ({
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

async function appendAuditLogInTransaction(
  db: Prisma.TransactionClient,
  input: AuditLogInput,
) {
  // Serialize the sequence and predecessor lookup per tenant. PostgreSQL
  // releases this advisory lock automatically at transaction end.
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`dz23:audit:${input.teamId}`}))`;

  const previous = await db.auditLog.findFirst({
    where: { teamId: input.teamId },
    orderBy: { sequence: "desc" },
    select: { hash: true, sequence: true },
  });
  const sequence = (previous?.sequence ?? 0n) + 1n;
  const createdAt = input.createdAt ?? new Date();
  const actorUserId = input.actorUserId ?? null;
  const resourceId = input.resourceId ?? null;
  const details = sanitizeAuditJson(input.details);
  const before = sanitizeAuditJson(input.before);
  const after = sanitizeAuditJson(input.after);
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

export async function appendAuditLog(db: AuditDb, input: AuditLogInput) {
  if ("$transaction" in db && typeof db.$transaction === "function") {
    return db.$transaction((tx) => appendAuditLogInTransaction(tx, input));
  }
  return appendAuditLogInTransaction(db, input);
}
