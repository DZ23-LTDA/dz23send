import { describe, expect, it, vi } from "vitest";
import {
  claimRecoverableMailOutbox,
  markMailOutboxCompleted,
  markMailOutboxEnqueued,
  markMailOutboxFailed,
  markMailOutboxPending,
  markMailOutboxProcessing,
  stageMailOutbox,
} from "./mail-outbox";

function makeDb(rows: any[] = []) {
  return {
    mailOutbox: {
      upsert: vi.fn().mockResolvedValue({ id: "outbox-1" }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findMany: vi.fn().mockResolvedValue(rows),
    },
  } as any;
}

describe("mail outbox", () => {
  it("stages a replayable payload before Redis is used", async () => {
    const db = makeDb();

    await stageMailOutbox(db, {
      emailId: "email-1",
      teamId: 7,
      region: "us-east-1",
      transactional: true,
      delay: 5000,
      content: { text: "hello" },
    });

    expect(db.mailOutbox.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          emailId: "email-1",
        },
        create: expect.objectContaining({
          emailId: "email-1",
          status: "PENDING",
          payload: expect.objectContaining({
            emailId: "email-1",
            content: { text: "hello" },
          }),
        }),
      }),
    );
  });

  it("claims pending and stale processing rows for restart recovery", async () => {
    const rows = [
      {
        id: "outbox-1",
        emailId: "email-1",
        status: "PENDING",
        payload: {
          emailId: "email-1",
          teamId: 7,
          region: "us-east-1",
          transactional: true,
        },
      },
      {
        id: "outbox-2",
        emailId: "email-2",
        status: "PROCESSING",
        lockedAt: new Date("2026-12-12T18:00:00.000Z"),
        payload: {
          emailId: "email-2",
          teamId: 7,
          region: "us-east-1",
          transactional: false,
        },
      },
    ];
    const db = makeDb(rows);
    const claimed = await claimRecoverableMailOutbox(db, {
      now: new Date("2026-12-12T19:00:00.000Z"),
      leaseMs: 120_000,
    });

    expect(claimed).toHaveLength(2);
    expect(db.mailOutbox.updateMany).toHaveBeenCalledTimes(2);
    expect(db.mailOutbox.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "outbox-1", status: "PENDING" },
        data: expect.objectContaining({ status: "DISPATCHING" }),
      }),
    );
  });

  it("keeps terminal and dispatch transitions explicit", async () => {
    const db = makeDb();
    await markMailOutboxEnqueued(db, "email-1");
    await markMailOutboxProcessing(db, "email-1");
    await markMailOutboxCompleted(db, "email-1");
    await markMailOutboxPending(db, "email-1", "redis unavailable");
    await markMailOutboxFailed(db, "email-1", new Error("terminal"));

    expect(db.mailOutbox.updateMany).toHaveBeenCalledTimes(5);
    expect(db.mailOutbox.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          emailId: "email-1",
          status: { not: "COMPLETED" },
        },
        data: expect.objectContaining({ status: "FAILED", lastError: "terminal" }),
      }),
    );
  });
});
