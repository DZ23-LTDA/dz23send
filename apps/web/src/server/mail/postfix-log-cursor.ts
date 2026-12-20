import type { PrismaClient } from "@prisma/client";
import { reconcilePostfixChunk } from "./postfix-reconciler";

type CursorDb = Pick<
  PrismaClient,
  | "mailLogCursor"
  | "deliveryRecipient"
  | "mailOutbox"
  | "email"
  | "emailQuotaReservation"
  | "$transaction"
>;

/**
 * Applies one ordered log chunk and advances its durable cursor. A caller
 * must resend a chunk when the supplied offset is stale; skipping a gap is
 * intentionally rejected.
 */
export async function consumePostfixLogChunk(
  db: CursorDb,
  input: {
    source: string;
    startOffset: bigint;
    nextOffset: bigint;
    lines: Iterable<string>;
    attempt?: number;
  },
) {
  const cursor = await db.mailLogCursor.upsert({
    where: { source: input.source },
    create: { source: input.source, offset: 0n },
    update: {},
  });

  if (cursor.offset !== input.startOffset) {
    return {
      advanced: false,
      expectedOffset: cursor.offset,
      messageRows: 0,
      deliveryRows: 0,
    };
  }

  const reconciled = await reconcilePostfixChunk(db, input.lines, {
    attempt: input.attempt,
  });
  // Never advance past an ambiguous event. Keeping the cursor at the same
  // offset makes the chunk replayable after the missing/competing durable
  // state is repaired, instead of silently losing the only log evidence that
  // can resolve an in-flight delivery.
  if ((reconciled.ambiguous ?? 0) > 0) {
    return {
      advanced: false,
      expectedOffset: input.startOffset,
      ...reconciled,
    };
  }
  const updated = await db.mailLogCursor.updateMany({
    where: { source: input.source, offset: input.startOffset },
    data: { offset: input.nextOffset },
  });

  return {
    advanced: updated.count === 1,
    expectedOffset: input.nextOffset,
    ...reconciled,
  };
}
