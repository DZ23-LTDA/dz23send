import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { verifyForwardingRouteToken } from "./forwarding-router";
import {
  forwardingDailyLimit,
  releaseForwardingQuota,
  reserveForwardingQuota,
  settleForwardingQuota,
} from "./forwarding-quota-reservation";

export type ForwardingDeliveryInput = {
  messageId: string;
  teamId: number;
  destinationId: string;
  raw: string;
  mailFrom?: string;
  routeToken?: string;
  routingHistory?: string[];
  /** Stable message identity carried by the signed route token across SMTP hops. */
  routeContextMessageId?: string;
  /** Internal-only secret supplied by the authenticated delivery boundary. */
  routeSecret?: string;
};

export type ForwardingDeliveryResult =
  | { status: "DELIVERED"; transportId: string }
  | { status: "ALREADY_DELIVERED"; transportId: string | null }
  | { status: "ALREADY_BOUNCED" }
  | { status: "BUSY" }
  | { status: "EXHAUSTED" }
  | { status: "QUOTA_EXHAUSTED"; available: number };

export type ForwardingBounceInput = {
  messageId: string;
  teamId: number;
  destinationId: string;
  correlationId?: string;
  finalRecipient: string;
};

export type ForwardingBounceResult =
  | { status: "CORRELATED" }
  | { status: "ALREADY_BOUNCED" }
  | { status: "NOT_FOUND" };

export const MAX_FORWARDING_ATTEMPTS = 8;
const FORWARDING_BACKOFF_BASE_MS = 5_000;
const FORWARDING_BACKOFF_MAX_MS = 15 * 60_000;

type DeliveryDb = Pick<
  PrismaClient,
  | "forwardingDelivery"
  | "forwardingDestination"
  | "forwardingQuotaReservation"
  | "team"
  | "$transaction"
>;

type BounceDb = Pick<PrismaClient, "forwardingDelivery">;

export async function reconcileForwardingBounce(
  db: BounceDb,
  input: ForwardingBounceInput,
  now = new Date(),
): Promise<ForwardingBounceResult> {
  if (
    !input.messageId ||
    input.messageId.length > 128 ||
    !Number.isSafeInteger(input.teamId) ||
    input.teamId < 1 ||
    !input.destinationId ||
    input.destinationId.length > 128 ||
    (input.correlationId !== undefined &&
      input.correlationId !== `${input.messageId}:${input.destinationId}`) ||
    !input.finalRecipient ||
    input.finalRecipient.length > 320
  ) {
    throw new Error("INVALID_FORWARDING_BOUNCE");
  }

  const existing = await db.forwardingDelivery.findFirst({
    where: {
      messageId: input.messageId,
      teamId: input.teamId,
      destinationId: input.destinationId,
    },
    select: { id: true, status: true },
  });
  if (!existing) return { status: "NOT_FOUND" };
  if (existing.status === "BOUNCED") return { status: "ALREADY_BOUNCED" };

  const updated = await db.forwardingDelivery.updateMany({
    where: {
      id: existing.id,
      teamId: input.teamId,
      status: { not: "BOUNCED" },
    },
    data: {
      status: "BOUNCED",
      processedAt: now,
      availableAt: now,
      lockedAt: null,
      leaseToken: null,
      lastError: `FORWARDING_BOUNCE:${input.finalRecipient}`.slice(0, 500),
    },
  });
  return updated.count === 1
    ? { status: "CORRELATED" }
    : { status: "ALREADY_BOUNCED" };
}

type RawSender = (input: {
  raw: string;
  envelopeFrom?: string;
  to: string[];
  emailId: string;
}) => Promise<string>;

export function forwardingBackoffMs(attempts: number) {
  if (!Number.isSafeInteger(attempts) || attempts < 1)
    return FORWARDING_BACKOFF_BASE_MS;
  return Math.min(
    FORWARDING_BACKOFF_MAX_MS,
    FORWARDING_BACKOFF_BASE_MS * 2 ** (attempts - 1),
  );
}

function validateInput(input: ForwardingDeliveryInput) {
  if (!input.messageId || input.messageId.length > 128)
    throw new Error("INVALID_FORWARDING_MESSAGE_ID");
  if (!Number.isSafeInteger(input.teamId) || input.teamId < 1)
    throw new Error("INVALID_FORWARDING_TENANT");
  if (!input.destinationId || input.destinationId.length > 128)
    throw new Error("INVALID_FORWARDING_DESTINATION");
  if (!input.raw || Buffer.byteLength(input.raw, "utf8") > 25 * 1024 * 1024) {
    throw new Error("INVALID_FORWARDING_MESSAGE");
  }
  if (input.routingHistory && input.routingHistory.length > 5) {
    throw new Error("INVALID_FORWARDING_ROUTE_TOKEN");
  }
  if (input.routeToken) {
    if (!input.routeSecret) throw new Error("INVALID_FORWARDING_ROUTE_TOKEN");
    let proof;
    try {
      proof = verifyForwardingRouteToken(input.routeToken, input.routeSecret);
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("FORWARDING_")) {
        throw error;
      }
      throw new Error("INVALID_FORWARDING_ROUTE_TOKEN");
    }
    const routeContextMessageId =
      input.routeContextMessageId ?? input.messageId;
    if (
      proof.tenantId !== input.teamId ||
      proof.messageId !== routeContextMessageId ||
      (input.routingHistory &&
        JSON.stringify(proof.history) !== JSON.stringify(input.routingHistory))
    ) {
      throw new Error("FORWARDING_ROUTE_CONTEXT_MISMATCH");
    }
  } else if (input.routingHistory?.length) {
    throw new Error("INVALID_FORWARDING_ROUTE_TOKEN");
  }
}

/**
 * Delivers one inbound effect through the DZ23 SMTP boundary. The database
 * row is the durable idempotency/audit key; raw content stays in the spool.
 */
export async function deliverForwardingMessage(
  db: DeliveryDb,
  input: ForwardingDeliveryInput,
  sendRaw: RawSender,
  now = new Date(),
  leaseMs = 120_000,
): Promise<ForwardingDeliveryResult> {
  validateInput(input);
  const destination = await db.forwardingDestination.findFirst({
    where: {
      id: input.destinationId,
      teamId: input.teamId,
      verifiedAt: { not: null },
    },
    select: { id: true, email: true },
  });
  if (!destination) throw new Error("FORWARDING_DESTINATION_NOT_VERIFIED");

  const existing = await db.forwardingDelivery.upsert({
    where: {
      messageId_destinationId: {
        messageId: input.messageId,
        destinationId: input.destinationId,
      },
    },
    create: {
      messageId: input.messageId,
      teamId: input.teamId,
      destinationId: input.destinationId,
      destinationTeamId: input.teamId,
      status: "PENDING",
      availableAt: now,
    },
    update: {},
  });
  if (existing.status === "COMPLETED") {
    // Repair a rare crash between the durable completion update and quota
    // settlement; replay remains safe and idempotent.
    await settleForwardingQuota(existing.id, db);
    return { status: "ALREADY_DELIVERED", transportId: existing.transportId };
  }
  if (existing.status === "BOUNCED") return { status: "ALREADY_BOUNCED" };
  if (
    existing.status === "EXHAUSTED" ||
    existing.attempts >= MAX_FORWARDING_ATTEMPTS
  ) {
    return { status: "EXHAUSTED" };
  }

  const team = await db.team.findUnique({
    where: { id: input.teamId },
    select: { plan: true, isActive: true, dailyEmailLimit: true },
  });
  if (!team) throw new Error("FORWARDING_TENANT_NOT_FOUND");
  const quota = await reserveForwardingQuota(
    {
      deliveryId: existing.id,
      teamId: input.teamId,
      messageId: input.messageId,
      destinationId: input.destinationId,
      date: now.toISOString().slice(0, 10),
      units: 1,
      limit: forwardingDailyLimit(team),
    },
    db,
  );
  if (!quota.reserved) {
    return { status: "QUOTA_EXHAUSTED", available: quota.available };
  }

  const cutoff = new Date(now.getTime() - leaseMs);
  const leaseToken = randomUUID();
  const claimed = await db.forwardingDelivery.updateMany({
    where: {
      id: existing.id,
      availableAt: { lte: now },
      OR: [
        { status: { in: ["PENDING", "FAILED"] } },
        { status: "PROCESSING", lockedAt: { lt: cutoff } },
      ],
    },
    data: {
      status: "PROCESSING",
      attempts: { increment: 1 },
      lockedAt: now,
      leaseToken,
      lastError: null,
    },
  });
  if (claimed.count !== 1) return { status: "BUSY" };

  try {
    const transportId = await sendRaw({
      raw: input.raw,
      envelopeFrom: input.mailFrom,
      to: [destination.email],
      emailId: input.messageId,
    });
    const completed = await db.forwardingDelivery.updateMany({
      where: { id: existing.id, status: "PROCESSING", leaseToken },
      data: {
        status: "COMPLETED",
        processedAt: now,
        lockedAt: null,
        leaseToken: null,
        transportId,
        lastError: null,
      },
    });
    if (completed.count !== 1) throw new Error("FORWARDING_LEASE_LOST");
    await settleForwardingQuota(existing.id, db);
    return { status: "DELIVERED", transportId };
  } catch (error) {
    const attempts = existing.attempts + 1;
    const exhausted = attempts >= MAX_FORWARDING_ATTEMPTS;
    const failed = await db.forwardingDelivery.updateMany({
      where: { id: existing.id, status: "PROCESSING", leaseToken },
      data: {
        status: exhausted ? "EXHAUSTED" : "FAILED",
        availableAt: new Date(now.getTime() + forwardingBackoffMs(attempts)),
        lockedAt: null,
        leaseToken: null,
        lastError:
          error instanceof Error
            ? error.message.slice(0, 500)
            : String(error).slice(0, 500),
      },
    });
    if (failed.count !== 1) throw new Error("FORWARDING_LEASE_LOST");
    if (exhausted) await releaseForwardingQuota(existing.id, db);
    throw error;
  }
}

/** Releases abandoned SMTP effects without touching the raw message spool. */
export async function reconcileForwardingDeliveries(
  db: DeliveryDb,
  input: { now?: Date; leaseMs?: number; limit?: number } = {},
) {
  const now = input.now ?? new Date();
  const leaseCutoff = new Date(now.getTime() - (input.leaseMs ?? 120_000));
  const rows = await db.forwardingDelivery.findMany({
    where: { status: "PROCESSING", lockedAt: { lt: leaseCutoff } },
    orderBy: { lockedAt: "asc" },
    take: input.limit ?? 100,
    select: { id: true, attempts: true, lockedAt: true, leaseToken: true },
  });
  let released = 0;
  let exhausted = 0;
  for (const row of rows) {
    const terminal = row.attempts >= MAX_FORWARDING_ATTEMPTS;
    const result = await db.forwardingDelivery.updateMany({
      where: {
        id: row.id,
        status: "PROCESSING",
        lockedAt: row.lockedAt,
        leaseToken: row.leaseToken,
      },
      data: {
        status: terminal ? "EXHAUSTED" : "FAILED",
        availableAt: new Date(
          now.getTime() + forwardingBackoffMs(row.attempts),
        ),
        lockedAt: null,
        leaseToken: null,
        lastError: "FORWARDING_PROCESSING_LEASE_EXPIRED",
      },
    });
    if (result.count !== 1) continue;
    if (terminal) {
      await releaseForwardingQuota(row.id, db);
      exhausted += 1;
    } else released += 1;
  }
  return { released, exhausted };
}
