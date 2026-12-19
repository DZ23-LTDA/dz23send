import { Queue, Worker } from "bullmq";
import { env } from "~/env";
import { logger } from "~/server/logger/log";
import {
  MAIL_OUTBOX_RECONCILIATION_QUEUE,
} from "~/server/queue/queue-constants";
import { getRedis, BULL_PREFIX } from "~/server/redis";
import { EmailQueueService } from "~/server/service/email-queue-service";
import { scheduleMailOutboxReconciliation } from "./mail-outbox-reconciliation-schedule";

const queue = new Queue(MAIL_OUTBOX_RECONCILIATION_QUEUE, {
  connection: getRedis(),
  prefix: BULL_PREFIX,
  skipVersionCheck: true,
});

const worker = new Worker(
  MAIL_OUTBOX_RECONCILIATION_QUEUE,
  async () => {
    const result = await EmailQueueService.reconcilePendingMailOutbox();
    logger.info(
      result,
      "[MailOutboxReconciliationJob]: processed recoverable outbox rows",
    );
  },
  {
    connection: getRedis(),
    prefix: BULL_PREFIX,
    skipVersionCheck: true,
  },
);

export const mailOutboxReconciliationQueue = queue;
export const mailOutboxReconciliationWorker = worker;

export async function closeMailOutboxReconciliationJob() {
  await worker.close();
  await queue.close();
}

await scheduleMailOutboxReconciliation(queue);

worker.on("failed", (job, error) => {
  logger.error(
    { jobId: job?.id, err: error },
    "[MailOutboxReconciliationJob]: reconciliation failed",
  );
});

if (env.DZ23_MODULE_SEND_ENABLED) {
  logger.info(
    { everyMs: 15_000 },
    "[MailOutboxReconciliationJob]: periodic recovery enabled",
  );
}
