import type {
  PrismaClient,
  QuarantineItem,
  QuarantineStatus,
} from "@prisma/client";

export type CreateQuarantineItemInput = {
  teamId: number;
  messageId: string;
  recipient: string;
  remoteAddress: string;
  mailFrom?: string;
  raw: string;
  reason: string;
};

type QuarantineDb = Pick<PrismaClient, "quarantineItem">;

export async function createQuarantineItem(
  db: QuarantineDb,
  input: CreateQuarantineItemInput,
): Promise<QuarantineItem> {
  if (
    !Number.isSafeInteger(input.teamId) ||
    input.teamId < 1 ||
    !input.messageId ||
    input.messageId.length > 128 ||
    !input.recipient ||
    input.recipient.length > 320 ||
    !input.remoteAddress ||
    input.remoteAddress.length > 255 ||
    (input.mailFrom !== undefined && input.mailFrom.length > 320) ||
    !input.raw ||
    !input.reason ||
    input.reason.length > 1_000
  ) {
    throw new Error("INVALID_QUARANTINE_ITEM");
  }
  if (Buffer.byteLength(input.raw, "utf8") > 25 * 1024 * 1024) {
    throw new Error("QUARANTINE_MESSAGE_TOO_LARGE");
  }

  return db.quarantineItem.upsert({
    where: {
      teamId_messageId: { teamId: input.teamId, messageId: input.messageId },
    },
    create: { ...input, status: "QUARANTINED" },
    update: {
      recipient: input.recipient,
      remoteAddress: input.remoteAddress,
      mailFrom: input.mailFrom,
      raw: input.raw,
      reason: input.reason,
      status: "QUARANTINED",
      releasedAt: null,
      rescannedAt: null,
      lastError: null,
    },
  });
}

export async function transitionQuarantineItem(
  db: QuarantineDb,
  teamId: number,
  id: string,
  status: Extract<QuarantineStatus, "RELEASED" | "RESCANNED" | "REJECTED">,
): Promise<QuarantineItem> {
  if (!Number.isSafeInteger(teamId) || teamId < 1 || !id) {
    throw new Error("INVALID_QUARANTINE_ITEM");
  }
  const item = await db.quarantineItem.findFirst({ where: { id, teamId } });
  if (!item) throw new Error("QUARANTINE_ITEM_NOT_FOUND");
  return db.quarantineItem.update({
    where: { id: item.id },
    data: {
      status,
      ...(status === "RELEASED" ? { releasedAt: new Date() } : {}),
      ...(status === "RESCANNED" ? { rescannedAt: new Date() } : {}),
    },
  });
}
