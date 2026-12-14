import { open } from "node:fs/promises";
import type { PrismaClient } from "@prisma/client";
import { consumePostfixLogChunk } from "./postfix-log-cursor";

type FileConsumerDb = Pick<
  PrismaClient,
  | "mailLogCursor"
  | "deliveryRecipient"
  | "mailOutbox"
  | "email"
  | "emailQuotaReservation"
  | "$transaction"
>;

/**
 * Reads only complete newline-terminated records from a Postfix log file.
 * Partial trailing records stay at the same offset and are retried next poll.
 */
export async function consumePostfixLogFile(
  db: FileConsumerDb,
  input: { source: string; path: string; attempt?: number },
) {
  const cursor = await db.mailLogCursor.findUnique({
    where: { source: input.source },
    select: { offset: true },
  });
  const startOffset = cursor?.offset ?? 0n;
  const handle = await open(input.path, "r");

  try {
    const stats = await handle.stat();
    if (startOffset > BigInt(stats.size)) {
      return {
        advanced: false,
        reason: "log-truncated" as const,
        expectedOffset: startOffset,
        messageRows: 0,
        deliveryRows: 0,
      };
    }

    const length = stats.size - Number(startOffset);
    if (length <= 0) {
      return {
        advanced: false,
        reason: "no-complete-records" as const,
        expectedOffset: startOffset,
        messageRows: 0,
        deliveryRows: 0,
      };
    }

    const buffer = Buffer.alloc(length);
    await handle.read(buffer, 0, length, Number(startOffset));
    const newline = buffer.lastIndexOf(0x0a);
    if (newline < 0) {
      return {
        advanced: false,
        reason: "partial-record" as const,
        expectedOffset: startOffset,
        messageRows: 0,
        deliveryRows: 0,
      };
    }

    const complete = buffer.subarray(0, newline + 1).toString("utf8");
    const nextOffset = startOffset + BigInt(newline + 1);
    return consumePostfixLogChunk(db, {
      source: input.source,
      startOffset,
      nextOffset,
      lines: complete.split(/\r?\n/).filter(Boolean),
      attempt: input.attempt,
    });
  } finally {
    await handle.close();
  }
}
