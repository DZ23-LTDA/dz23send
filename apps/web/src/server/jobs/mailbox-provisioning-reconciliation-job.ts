import { Queue, Worker } from "bullmq";
import { env } from "~/env";
import { db } from "~/server/db";
import { getRedis, BULL_PREFIX } from "~/server/redis";
import { logger } from "~/server/logger/log";
import { stalwartAdminClient } from "~/server/mail/stalwart-jmap";
import { detectMailboxProvisioningDrift } from "~/server/mail/mailbox-provisioning-reconciliation";
import {
  DEFAULT_QUEUE_OPTIONS,
  MAILBOX_PROVISIONING_RECONCILIATION_QUEUE,
} from "~/server/queue/queue-constants";

if (env.DZ23_MAILBOX_STORE !== "stalwart") {
  throw new Error(
    "mailbox-provisioning-reconciliation-job imported without the Stalwart store",
  );
}

const queue = new Queue(MAILBOX_PROVISIONING_RECONCILIATION_QUEUE, {
  connection: getRedis(),
  prefix: BULL_PREFIX,
  skipVersionCheck: true,
});

const worker = new Worker(
  MAILBOX_PROVISIONING_RECONCILIATION_QUEUE,
  async () => {
    const store = stalwartAdminClient();
    if (!store) throw new Error("Stalwart admin credentials are not configured");
    const [mailboxes, storeAccounts] = await Promise.all([
      db.mailbox.findMany({
        select: { id: true, address: true, enabled: true, storeAccountId: true },
      }),
      store.listAccounts(),
    ]);
    const drift = detectMailboxProvisioningDrift(mailboxes, storeAccounts);
    const payload = {
      event: "dz23.mailbox.provisioning.reconciliation",
      mailboxCount: mailboxes.length,
      storeAccountCount: storeAccounts.length,
      driftCount: drift.length,
      driftKinds: drift.map((item) => item.kind),
    };
    if (drift.length > 0) {
      logger.error(payload, "[MailboxProvisioningReconciliationJob]: drift detected");
    } else {
      logger.info(payload, "[MailboxProvisioningReconciliationJob]: inventory reconciled");
    }
    return payload;
  },
  {
    connection: getRedis(),
    prefix: BULL_PREFIX,
    skipVersionCheck: true,
  },
);

await queue.upsertJobScheduler(
  "mailbox-provisioning-reconciliation",
  { every: 60_000 },
  { opts: { ...DEFAULT_QUEUE_OPTIONS } },
);

worker.on("failed", (job, error) => {
  logger.error(
    { event: "dz23.mailbox.provisioning.reconciliation", jobId: job?.id, err: error },
    "[MailboxProvisioningReconciliationJob]: reconciliation failed",
  );
});
