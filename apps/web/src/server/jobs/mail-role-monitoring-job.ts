import { Queue, Worker } from "bullmq";

import { env } from "~/env";
import { db } from "~/server/db";
import { logger } from "~/server/logger/log";
import { monitorMailRoleboxes } from "~/server/mail/mail-role-monitoring";
import { provisionMissingMailRoleboxes } from "~/server/mail/mail-role-provisioning";
import { BULL_PREFIX, getRedis } from "~/server/redis";
import {
  DEFAULT_QUEUE_OPTIONS,
  MAIL_ROLE_MONITORING_QUEUE,
} from "~/server/queue/queue-constants";

const queue = new Queue(MAIL_ROLE_MONITORING_QUEUE, {
  connection: getRedis(),
  prefix: BULL_PREFIX,
  skipVersionCheck: true,
});

const worker = new Worker(
  MAIL_ROLE_MONITORING_QUEUE,
  async () => {
    const provisioning = await provisionMissingMailRoleboxes(db);
    const monitoring = await monitorMailRoleboxes(db);
    const result = { ...provisioning, ...monitoring };
    logger.info(
      { event: "dz23.mail.role.monitoring", ...result },
      "[MailRoleMonitoringJob]: role mailbox monitoring completed",
    );
    return result;
  },
  {
    connection: getRedis(),
    prefix: BULL_PREFIX,
    skipVersionCheck: true,
  },
);

if (env.REDIS_URL) {
  await queue.upsertJobScheduler(
    "mail-role-monitoring",
    { every: 15 * 60_000 },
    { opts: { ...DEFAULT_QUEUE_OPTIONS } },
  );
}

worker.on("failed", (job, error) => {
  logger.error(
    { event: "dz23.mail.role.monitoring", jobId: job?.id, err: error },
    "[MailRoleMonitoringJob]: role mailbox monitoring failed",
  );
});

export const mailRoleMonitoringWorker = worker;
