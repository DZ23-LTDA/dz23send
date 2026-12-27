import { Queue, Worker } from "bullmq";
import { getRedis, BULL_PREFIX } from "~/server/redis";
import { logger } from "~/server/logger/log";
import { DEFAULT_QUEUE_OPTIONS } from "../queue/queue-constants";
import { reconcileStripeBilling } from "../billing/stripe-reconciliation";

export const STRIPE_RECONCILIATION_QUEUE = "stripe-billing-reconciliation";

const queue = new Queue(STRIPE_RECONCILIATION_QUEUE, {
  connection: getRedis(),
  prefix: BULL_PREFIX,
  skipVersionCheck: true,
});

const worker = new Worker(
  STRIPE_RECONCILIATION_QUEUE,
  async () => {
    const result = await reconcileStripeBilling();
    logger.info(result, "[StripeReconciliation]: Completed billing sweep");
    return result;
  },
  {
    connection: getRedis(),
    prefix: BULL_PREFIX,
    skipVersionCheck: true,
  },
);

await queue.upsertJobScheduler(
  "stripe-billing-reconciliation-every-six-hours",
  { pattern: "0 */6 * * *", tz: "UTC" },
  { opts: { ...DEFAULT_QUEUE_OPTIONS } },
);

worker.on("completed", (job) => {
  logger.info({ jobId: job.id }, "[StripeReconciliation]: Job completed");
});

worker.on("failed", (job, error) => {
  logger.error(
    { err: error, jobId: job?.id },
    "[StripeReconciliation]: Job failed",
  );
});

