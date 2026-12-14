import type { PrismaClient } from "@prisma/client";

const SEARCH_INDEX_STATUS = {
  READY: "READY",
  REBUILDING: "REBUILDING",
  FAILED: "FAILED",
} as const;

export async function markSearchIndexRebuilding(
  db: PrismaClient,
  mailboxId: string,
) {
  return db.searchIndexState.upsert({
    where: { mailboxId },
    create: { mailboxId, status: SEARCH_INDEX_STATUS.REBUILDING },
    update: { status: SEARCH_INDEX_STATUS.REBUILDING, lastError: null },
  });
}

export async function markSearchIndexReady(
  db: PrismaClient,
  mailboxId: string,
  indexedMessageCount: number,
) {
  return db.searchIndexState.upsert({
    where: { mailboxId },
    create: {
      mailboxId,
      status: SEARCH_INDEX_STATUS.READY,
      indexedMessageCount,
      lastIndexedAt: new Date(),
    },
    update: {
      status: SEARCH_INDEX_STATUS.READY,
      indexedMessageCount,
      lastIndexedAt: new Date(),
      lastError: null,
    },
  });
}

export async function markSearchIndexFailed(
  db: PrismaClient,
  mailboxId: string,
  error: unknown,
) {
  const lastError = error instanceof Error ? error.message : String(error);
  return db.searchIndexState.upsert({
    where: { mailboxId },
    create: { mailboxId, status: SEARCH_INDEX_STATUS.FAILED, lastError },
    update: { status: SEARCH_INDEX_STATUS.FAILED, lastError },
  });
}
