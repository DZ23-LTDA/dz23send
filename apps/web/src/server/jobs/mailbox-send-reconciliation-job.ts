import { Queue, Worker } from "bullmq";
import { env } from "~/env";
import { db } from "~/server/db";
import { getRedis, BULL_PREFIX } from "~/server/redis";
import { logger } from "~/server/logger/log";
import {
  DEFAULT_QUEUE_OPTIONS,
  MAILBOX_SEND_RECONCILIATION_QUEUE,
} from "~/server/queue/queue-constants";
import { reconcilePendingMailboxSends } from "~/server/mail/mailbox-send-reconciler";

if (env.DZ23_MAILBOX_STORE !== "stalwart") {
  throw new Error(
    "mailbox-send-reconciliation-job imported without the Stalwart store",
  );
}

const queue = new Queue(MAILBOX_SEND_RECONCILIATION_QUEUE, {
  connection: getRedis(),
  prefix: BULL_PREFIX,
  skipVersionCheck: true,
});

const worker = new Worker(
  MAILBOX_SEND_RECONCILIATION_QUEUE,
  async () => {
    const result = await reconcilePendingMailboxSends(db);
    logger.info(result, "[MailboxSendReconciliationJob]: processed pending sends");
  },
  {
    connection: getRedis(),
    prefix: BULL_PREFIX,
    skipVersionCheck: true,
  },
);

await queue.upsertJobScheduler(
  "mailbox-send-reconciliation",
  { every: 15_000 },
  { opts: { ...DEFAULT_QUEUE_OPTIONS } },
);

worker.on("failed", (job, error) => {
  logger.error(
    { jobId: job?.id, err: error },
    "[MailboxSendReconciliationJob]: reconciliation failed",
  );
});
