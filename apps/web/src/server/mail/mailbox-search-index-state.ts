const SEARCH_INDEX_STATUS = {
  READY: "READY",
  REBUILDING: "REBUILDING",
  FAILED: "FAILED",
} as const;

export type SearchIndexStateDb = {
  searchIndexState: {
    upsert(args: {
      where: { mailboxId: string };
      create: {
        mailboxId: string;
        teamId: number;
        status: string;
        indexedMessageCount?: number;
        lastIndexedAt?: Date;
        lastError?: string | null;
      };
      update: {
        status: string;
        indexedMessageCount?: number;
        lastIndexedAt?: Date;
        lastError?: string | null;
      };
    }): Promise<unknown>;
  };
};

export async function markSearchIndexRebuilding(
  db: SearchIndexStateDb,
  teamId: number,
  mailboxId: string,
) {
  return db.searchIndexState.upsert({
    where: { mailboxId },
    create: { mailboxId, teamId, status: SEARCH_INDEX_STATUS.REBUILDING },
    update: { status: SEARCH_INDEX_STATUS.REBUILDING, lastError: null },
  });
}

export async function markSearchIndexReady(
  db: SearchIndexStateDb,
  teamId: number,
  mailboxId: string,
  indexedMessageCount: number,
) {
  return db.searchIndexState.upsert({
    where: { mailboxId },
    create: {
      mailboxId,
      teamId,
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
  db: SearchIndexStateDb,
  teamId: number,
  mailboxId: string,
  error: unknown,
) {
  const lastError = error instanceof Error ? error.message : String(error);
  return db.searchIndexState.upsert({
    where: { mailboxId },
    create: { mailboxId, teamId, status: SEARCH_INDEX_STATUS.FAILED, lastError },
    update: { status: SEARCH_INDEX_STATUS.FAILED, lastError },
  });
}
