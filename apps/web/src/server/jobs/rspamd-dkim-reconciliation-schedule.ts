import type { Queue } from "bullmq";
import { DEFAULT_QUEUE_OPTIONS } from "~/server/queue/queue-constants";

type DkimReconciliationQueue = Pick<Queue, "add" | "upsertJobScheduler">;

/**
 * Keep startup convergence and periodic recovery on the same queue contract.
 * The scheduler protects later rotations/restarts; the one-off job closes the
 * provisioning window immediately after the worker starts.
 */
export async function scheduleDkimReconciliation(
  queue: DkimReconciliationQueue,
) {
  await queue.upsertJobScheduler(
    "rspamd-dkim-reconciliation",
    { every: 60_000 },
    { opts: { ...DEFAULT_QUEUE_OPTIONS } },
  );
  await queue.add("startup-reconciliation", {}, { ...DEFAULT_QUEUE_OPTIONS });
}
