import { db } from "../db";
import { safeErrorMessage } from "~/server/observability/safe-error";

const CLAIM_TIMEOUT_MS = 5 * 60 * 1000;

type StripeEventInput = {
  eventId: string;
  eventType: string;
  customerId?: string;
  providerCreatedAt?: Date;
  now?: Date;
};

async function markIfStale(input: StripeEventInput, now: Date) {
  if (!input.customerId || !input.providerCreatedAt) return false;

  const latest = await db.stripeEvent.findFirst({
    where: {
      customerId: input.customerId,
      status: "PROCESSED",
      providerCreatedAt: { not: null },
      NOT: { eventId: input.eventId },
    },
    orderBy: { providerCreatedAt: "desc" },
    select: { providerCreatedAt: true },
  });

  if (
    !latest?.providerCreatedAt ||
    latest.providerCreatedAt <= input.providerCreatedAt
  ) {
    return false;
  }

  await db.stripeEvent.updateMany({
    where: { eventId: input.eventId, status: "PROCESSING" },
    data: { status: "PROCESSED", processedAt: now, lastError: null },
  });
  return true;
}

export async function claimStripeEvent(
  input: StripeEventInput,
): Promise<boolean> {
  const now = input.now ?? new Date();

  try {
    await db.stripeEvent.create({
      data: {
        eventId: input.eventId,
        eventType: input.eventType,
        customerId: input.customerId,
        providerCreatedAt: input.providerCreatedAt,
        claimedAt: now,
        receivedAt: now,
        status: "PROCESSING",
      },
    });
    return (await markIfStale(input, now)) ? false : true;
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
  }

  const existing = await db.stripeEvent.findUnique({
    where: { eventId: input.eventId },
  });
  if (!existing || existing.status === "PROCESSED") return false;

  if (await markIfStale(input, now)) return false;

  const staleBefore = new Date(now.getTime() - CLAIM_TIMEOUT_MS);
  const reclaimed = await db.stripeEvent.updateMany({
    where: {
      eventId: input.eventId,
      status: { in: ["FAILED", "PROCESSING"] },
      OR: [{ status: "FAILED" }, { claimedAt: { lt: staleBefore } }],
    },
    data: {
      status: "PROCESSING",
      claimedAt: now,
      lastError: null,
      processedAt: null,
      customerId: input.customerId,
      eventType: input.eventType,
      providerCreatedAt: input.providerCreatedAt,
    },
  });

  return reclaimed.count === 1;
}

export async function completeStripeEvent(eventId: string, now = new Date()) {
  await db.stripeEvent.updateMany({
    where: { eventId, status: "PROCESSING" },
    data: { status: "PROCESSED", processedAt: now, lastError: null },
  });
}

export async function failStripeEvent(eventId: string, error: unknown) {
  const lastError = safeErrorMessage(error);
  await db.stripeEvent.updateMany({
    where: { eventId, status: "PROCESSING" },
    data: { status: "FAILED", lastError: lastError.slice(0, 1000) },
  });
}

function isUniqueViolation(error: unknown) {
  return Boolean(
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "P2002",
  );
}
