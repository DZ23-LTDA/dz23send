import { describe, expect, it, vi } from "vitest";
import {
  markSearchIndexFailed,
  markSearchIndexReady,
  markSearchIndexRebuilding,
} from "./mailbox-search-index-state";
import type { SearchIndexStateDb } from "./mailbox-search-index-state";

type FakeDb = {
  searchIndexState: {
    upsert: SearchIndexStateDb["searchIndexState"]["upsert"];
  };
};

function fakeDb(): FakeDb {
  return {
    searchIndexState: {
      upsert: vi.fn().mockResolvedValue({}) as SearchIndexStateDb["searchIndexState"]["upsert"],
    },
  };
}

describe("mailbox search index state", () => {
  it("transitions a mailbox into rebuilding and ready", async () => {
    const db = fakeDb();
    await markSearchIndexRebuilding(db, "mailbox-1");
    await markSearchIndexReady(db, "mailbox-1", 42);
    expect(db.searchIndexState.upsert).toHaveBeenNthCalledWith(1, {
      where: { mailboxId: "mailbox-1" },
      create: { mailboxId: "mailbox-1", status: "REBUILDING" },
      update: { status: "REBUILDING", lastError: null },
    });
    expect(db.searchIndexState.upsert).toHaveBeenNthCalledWith(2, expect.objectContaining({
      update: expect.objectContaining({
        status: "READY",
        indexedMessageCount: 42,
        lastError: null,
      }),
    }));
  });

  it("keeps the failure reason for recovery", async () => {
    const db = fakeDb();
    await markSearchIndexFailed(db, "mailbox-1", new Error("store offline"));
    expect(db.searchIndexState.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        status: "FAILED",
        lastError: "store offline",
      }),
    }));
  });
});
