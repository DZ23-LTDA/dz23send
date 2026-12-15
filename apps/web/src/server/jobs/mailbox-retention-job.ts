import { Queue, Worker } from "bullmq";
import { db } from "~/server/db";
import { logger } from "~/server/logger/log";
import { getRedis, BULL_PREFIX } from "~/server/redis";
import {
  DEFAULT_QUEUE_OPTIONS,
  MAILBOX_RETENTION_QUEUE,
} from "~/server/queue/queue-constants";
import {
  deleteDocumentObject,
  isStorageConfigured,
} from "~/server/service/storage-service";
import { purgeMailboxRetention } from "~/server/mail/mailbox-retention";

let initialized = false;

export async function runMailboxRetentionPurge(now = new Date()) {
  if (!isStorageConfigured()) {
    throw new Error("Mailbox retention requires configured object storage");
  }
  return purgeMailboxRetention(db, { deleteObject: deleteDocumentObject }, now);
}

export async function initMailboxRetentionJob() {
  if (initialized || !isStorageConfigured()) return false;

  const connection = getRedis();
  const queue = new Queue(MAILBOX_RETENTION_QUEUE, {
    connection,
    prefix: BULL_PREFIX,
    skipVersionCheck: true,
  });
  const worker = new Worker(
    MAILBOX_RETENTION_QUEUE,
    async () => {
      const result = await runMailboxRetentionPurge();
      logger.info(result, "[MailboxRetentionJob]: Purge completed");
      return result;
    },
    {
      connection,
      concurrency: 1,
      prefix: BULL_PREFIX,
      skipVersionCheck: true,
    },
  );

  await queue.upsertJobScheduler(
    "mailbox-retention-daily",
    { pattern: "0 4 * * *", tz: "UTC" },
    { opts: { ...DEFAULT_QUEUE_OPTIONS } },
  );

  worker.on("completed", (job) => {
    logger.info({ jobId: job.id }, "[MailboxRetentionJob]: Job completed");
  });
  worker.on("failed", (job, error) => {
    logger.error(
      { err: error, jobId: job?.id },
      "[MailboxRetentionJob]: Job failed",
    );
  });

  initialized = true;
  return true;
}
