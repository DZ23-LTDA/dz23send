import { Queue, Worker } from "bullmq";
import { env } from "~/env";
import { db } from "~/server/db";
import { logger } from "~/server/logger/log";
import { createRspamdDkimControllerBoundary } from "~/server/mail/rspamd-dkim-controller";
import { reconcileAllActiveDkimKeys } from "~/server/mail/rspamd-dkim-reconciliation";
import { getRedis, BULL_PREFIX } from "~/server/redis";
import {
  DEFAULT_QUEUE_OPTIONS,
  RSPAMD_DKIM_RECONCILIATION_QUEUE,
} from "~/server/queue/queue-constants";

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

await queue.upsertJobScheduler(
  "rspamd-dkim-reconciliation",
  { every: 60_000 },
  { opts: { ...DEFAULT_QUEUE_OPTIONS } },
);

// Reconcile immediately on process startup so a newly provisioned owned
// domain does not wait for the first 60-second scheduler tick. The scheduler
// remains the durable recovery path for later rotations and restarts.
await queue.add("startup-reconciliation", {}, { ...DEFAULT_QUEUE_OPTIONS });

worker.on("failed", (job, error) => {
  logger.error(
    { event: "dz23.rspamd.dkim.reconciliation", jobId: job?.id, err: error },
    "[RspamdDkimReconciliationJob]: reconciliation failed",
  );
});
