import type {
  PrismaClient,
  QuarantineItem,
  QuarantineStatus,
} from "@prisma/client";
import { env } from "~/env";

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

export type QuarantineRescanDecision =
  | { action: "accept"; reason?: string }
  | { action: "reject"; reason?: string; code?: number }
  | { action: "quarantine"; reason?: string; code?: number };

/**
 * Executes a re-scan in the private inbound policy boundary. The control
 * plane never treats a missing callback or a malformed response as a pass.
 */
export async function rescanQuarantineItem(
  db: QuarantineDb,
  teamId: number,
  id: string,
) {
  if (!Number.isSafeInteger(teamId) || teamId < 1 || !id) {
    throw new Error("INVALID_QUARANTINE_ITEM");
  }
  const item = await db.quarantineItem.findFirst({ where: { id, teamId } });
  if (!item) throw new Error("QUARANTINE_ITEM_NOT_FOUND");
  if (item.status === "RESCANNED") return { item, decision: { action: "accept" as const } };
  if (item.status !== "QUARANTINED")
    throw new Error("QUARANTINE_ITEM_NOT_RESCANNABLE");

  const url = env.DZ23_INBOUND_QUARANTINE_RESCAN_URL;
  const token = env.DZ23_INBOUND_SYNC_TOKEN;
  if (!url || !token) throw new Error("QUARANTINE_RESCAN_NOT_CONFIGURED");

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        teamId: item.teamId,
        messageId: item.messageId,
        recipient: item.recipient,
        remoteAddress: item.remoteAddress,
        mailFrom: item.mailFrom,
        raw: item.raw,
      }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new Error("QUARANTINE_RESCAN_UNAVAILABLE");
  }
  const body = (await response.json().catch(() => null)) as
    | Partial<QuarantineRescanDecision>
    | null;
  if (!response.ok) throw new Error("QUARANTINE_RESCAN_FAILED");
  if (
    !body ||
    (body.action !== "accept" &&
      body.action !== "reject" &&
      body.action !== "quarantine")
  ) {
    throw new Error("QUARANTINE_RESCAN_INVALID_RESULT");
  }

  if (body.action === "accept") {
    const rescanned = await transitionQuarantineItem(
      db,
      teamId,
      item.id,
      "RESCANNED",
    );
    return { item: rescanned, decision: body };
  }
  if (body.action === "reject") {
    const rejected = await transitionQuarantineItem(
      db,
      teamId,
      item.id,
      "REJECTED",
    );
    return { item: rejected, decision: body };
  }

  const held = await db.quarantineItem.update({
    where: { id: item.id },
    data: {
      lastError: `RESCAN_QUARANTINED${body.reason ? `: ${body.reason}` : ""}`.slice(
        0,
        1_000,
      ),
    },
  });
  return { item: held, decision: body };
}
