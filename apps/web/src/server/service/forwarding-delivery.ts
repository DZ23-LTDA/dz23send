import type { PrismaClient } from "@prisma/client";

export type ForwardingDeliveryInput = {
  messageId: string;
  teamId: number;
  destinationId: string;
  raw: string;
  mailFrom?: string;
};

export type ForwardingDeliveryResult =
  | { status: "DELIVERED"; transportId: string }
  | { status: "ALREADY_DELIVERED"; transportId: string | null }
  | { status: "BUSY" };

type DeliveryDb = Pick<PrismaClient, "forwardingDelivery" | "forwardingDestination">;

type RawSender = (input: {
  raw: string;
  envelopeFrom?: string;
  to: string[];
  emailId: string;
}) => Promise<string>;

function validateInput(input: ForwardingDeliveryInput) {
  if (!input.messageId || input.messageId.length > 128) throw new Error("INVALID_FORWARDING_MESSAGE_ID");
  if (!Number.isSafeInteger(input.teamId) || input.teamId < 1) throw new Error("INVALID_FORWARDING_TENANT");
  if (!input.destinationId || input.destinationId.length > 128) throw new Error("INVALID_FORWARDING_DESTINATION");
  if (!input.raw || Buffer.byteLength(input.raw, "utf8") > 25 * 1024 * 1024) {
    throw new Error("INVALID_FORWARDING_MESSAGE");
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
    where: { messageId_destinationId: { messageId: input.messageId, destinationId: input.destinationId } },
    create: {
      messageId: input.messageId,
      teamId: input.teamId,
      destinationId: input.destinationId,
      status: "PENDING",
    },
    update: {},
  });
  if (existing.status === "COMPLETED") {
    return { status: "ALREADY_DELIVERED", transportId: existing.transportId };
  }

  const cutoff = new Date(now.getTime() - leaseMs);
  const claimed = await db.forwardingDelivery.updateMany({
    where: {
      id: existing.id,
      OR: [
        { status: { in: ["PENDING", "FAILED"] } },
        { status: "PROCESSING", lockedAt: { lt: cutoff } },
      ],
    },
    data: { status: "PROCESSING", attempts: { increment: 1 }, lockedAt: now, lastError: null },
  });
  if (claimed.count !== 1) return { status: "BUSY" };

  try {
    const transportId = await sendRaw({
      raw: input.raw,
      envelopeFrom: input.mailFrom,
      to: [destination.email],
      emailId: input.messageId,
    });
    await db.forwardingDelivery.updateMany({
      where: { id: existing.id, status: "PROCESSING" },
      data: { status: "COMPLETED", processedAt: now, lockedAt: null, transportId, lastError: null },
    });
    return { status: "DELIVERED", transportId };
  } catch (error) {
    await db.forwardingDelivery.updateMany({
      where: { id: existing.id, status: "PROCESSING" },
      data: {
        status: "FAILED",
        lockedAt: null,
        lastError: error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500),
      },
    });
    throw error;
  }
}
