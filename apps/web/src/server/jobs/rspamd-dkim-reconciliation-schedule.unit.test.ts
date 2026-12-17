import { describe, expect, it, vi } from "vitest";
import { DEFAULT_QUEUE_OPTIONS } from "~/server/queue/queue-constants";
import { scheduleDkimReconciliation } from "./rspamd-dkim-reconciliation-schedule";

describe("Rspamd DKIM reconciliation schedule", () => {
  it("registers periodic recovery and immediate startup convergence", async () => {
    const queue = {
      upsertJobScheduler: vi.fn().mockResolvedValue(undefined),
      add: vi.fn().mockResolvedValue(undefined),
    };

    await scheduleDkimReconciliation(queue);

    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      "rspamd-dkim-reconciliation",
      { every: 60_000 },
      { opts: { ...DEFAULT_QUEUE_OPTIONS } },
    );
    expect(queue.add).toHaveBeenCalledWith(
      "startup-reconciliation",
      {},
      { ...DEFAULT_QUEUE_OPTIONS },
    );
    const schedulerOrder = queue.upsertJobScheduler.mock.invocationCallOrder[0];
    const startupOrder = queue.add.mock.invocationCallOrder[0];
    expect(schedulerOrder).toBeDefined();
    expect(startupOrder).toBeDefined();
    expect(schedulerOrder!).toBeLessThan(startupOrder!);
  });

  it("does not enqueue startup work if scheduler registration fails", async () => {
    const queue = {
      upsertJobScheduler: vi
        .fn()
        .mockRejectedValue(new Error("scheduler unavailable")),
      add: vi.fn(),
    };

    await expect(scheduleDkimReconciliation(queue)).rejects.toThrow(
      "scheduler unavailable",
    );
    expect(queue.add).not.toHaveBeenCalled();
  });
});
