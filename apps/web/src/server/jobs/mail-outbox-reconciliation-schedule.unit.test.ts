import { describe, expect, it, vi } from "vitest";
import { DEFAULT_QUEUE_OPTIONS } from "~/server/queue/queue-constants";
import { scheduleMailOutboxReconciliation } from "./mail-outbox-reconciliation-schedule";

describe("Mail outbox reconciliation schedule", () => {
  it("registers a 15-second periodic recovery scheduler", async () => {
    const queue = { upsertJobScheduler: vi.fn().mockResolvedValue(undefined) };

    await scheduleMailOutboxReconciliation(queue);

    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      "mail-outbox-reconciliation",
      { every: 15_000 },
      { opts: { ...DEFAULT_QUEUE_OPTIONS } },
    );
  });

  it("fails closed when scheduler registration fails", async () => {
    const queue = {
      upsertJobScheduler: vi
        .fn()
        .mockRejectedValue(new Error("scheduler unavailable")),
    };

    await expect(scheduleMailOutboxReconciliation(queue)).rejects.toThrow(
      "scheduler unavailable",
    );
  });
});
