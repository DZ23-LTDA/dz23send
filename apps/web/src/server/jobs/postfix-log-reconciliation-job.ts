import { Queue, Worker } from "bullmq";
import { env } from "~/env";
import { db } from "~/server/db";
import { getRedis, BULL_PREFIX } from "~/server/redis";
import { logger } from "~/server/logger/log";
import {
  DEFAULT_QUEUE_OPTIONS,
  POSTFIX_LOG_RECONCILIATION_QUEUE,
} from "~/server/queue/queue-constants";
import { consumePostfixLogFile } from "~/server/mail/postfix-log-file-consumer";

const logPath = env.DZ23_POSTFIX_LOG_PATH;

if (!logPath) {
  throw new Error(
    "postfix-log-reconciliation-job imported without DZ23_POSTFIX_LOG_PATH",
  );
}

const source = env.DZ23_POSTFIX_LOG_SOURCE ?? logPath;
const queue = new Queue(POSTFIX_LOG_RECONCILIATION_QUEUE, {
  connection: getRedis(),
  prefix: BULL_PREFIX,
  skipVersionCheck: true,
});

const worker = new Worker(
  POSTFIX_LOG_RECONCILIATION_QUEUE,
  async () => {
    const result = await consumePostfixLogFile(db, {
      source,
      path: logPath,
    });
    logger.info(
      { source, ...result },
      "[PostfixLogReconciliationJob]: processed MTA log chunk",
    );
  },
  {
    connection: getRedis(),
    prefix: BULL_PREFIX,
    skipVersionCheck: true,
  },
);

await queue.upsertJobScheduler(
  "postfix-log-reconciliation",
  { every: 5_000 },
  { opts: { ...DEFAULT_QUEUE_OPTIONS } },
);

worker.on("failed", (job, error) => {
  logger.error(
    { jobId: job?.id, err: error, source },
    "[PostfixLogReconciliationJob]: reconciliation failed",
  );
});
