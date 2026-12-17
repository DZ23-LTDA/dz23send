import { Queue, Worker } from "bullmq";
import { env } from "~/env";
import { db } from "~/server/db";
import { logger } from "~/server/logger/log";
import { createRspamdDkimControllerBoundary } from "~/server/mail/rspamd-dkim-controller";
import { reconcileAllActiveDkimKeys } from "~/server/mail/rspamd-dkim-reconciliation";
import { scheduleDkimReconciliation } from "~/server/jobs/rspamd-dkim-reconciliation-schedule";
import { getRedis, BULL_PREFIX } from "~/server/redis";
import { RSPAMD_DKIM_RECONCILIATION_QUEUE } from "~/server/queue/queue-constants";

if (
  !env.DZ23_DKIM_MASTER_KEY ||
  !env.DZ23_RSPAMD_DKIM_ROOT ||
  !env.DZ23_RSPAMD_CONTROLLER_URL
) {
  throw new Error(
    "Rspamd DKIM reconciliation requires DZ23_DKIM_MASTER_KEY, DZ23_RSPAMD_DKIM_ROOT, and DZ23_RSPAMD_CONTROLLER_URL",
  );
}

const dkimMasterKey = env.DZ23_DKIM_MASTER_KEY;
const dkimRoot = env.DZ23_RSPAMD_DKIM_ROOT;
const controllerUrl = env.DZ23_RSPAMD_CONTROLLER_URL;

const queue = new Queue(RSPAMD_DKIM_RECONCILIATION_QUEUE, {
  connection: getRedis(),
  prefix: BULL_PREFIX,
  skipVersionCheck: true,
});
const reloader = createRspamdDkimControllerBoundary({
  baseUrl: controllerUrl,
  password: env.DZ23_RSPAMD_CONTROLLER_PASSWORD,
});

const worker = new Worker(
  RSPAMD_DKIM_RECONCILIATION_QUEUE,
  async () => {
    const results = await reconcileAllActiveDkimKeys(
      db,
      dkimRoot,
      dkimMasterKey,
      reloader,
    );
    logger.info(
      {
        teams: results.length,
        syncedKeys: results.reduce((sum, result) => sum + result.syncedKeys, 0),
      },
      "[RspamdDkimReconciliationJob]: applied active DKIM maps",
    );
  },
  {
    connection: getRedis(),
    prefix: BULL_PREFIX,
    skipVersionCheck: true,
  },
);

// Export the live handles so integration harnesses and graceful shutdown code
// can close the same BullMQ resources created by this module. The production
// startup path remains side-effectful through the module import below.
export const rspamdDkimReconciliationQueue = queue;
export const rspamdDkimReconciliationWorker = worker;

export async function closeRspamdDkimReconciliationJob() {
  await worker.close();
  await queue.close();
}

await scheduleDkimReconciliation(queue);

worker.on("failed", (job, error) => {
  logger.error(
    { event: "dz23.rspamd.dkim.reconciliation", jobId: job?.id, err: error },
    "[RspamdDkimReconciliationJob]: reconciliation failed",
  );
});
