import type { Queue } from "bullmq";
import { DEFAULT_QUEUE_OPTIONS } from "~/server/queue/queue-constants";

type MailOutboxReconciliationQueue = Pick<Queue, "upsertJobScheduler">;

export async function scheduleMailOutboxReconciliation(
  queue: MailOutboxReconciliationQueue,
) {
  await queue.upsertJobScheduler(
    "mail-outbox-reconciliation",
    { every: 15_000 },
    { opts: { ...DEFAULT_QUEUE_OPTIONS } },
  );
}
