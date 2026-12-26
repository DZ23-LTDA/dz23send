import { isCloud, isEmailCleanupEnabled } from "~/utils/common";

let initialized = false;

/**
 * Add things here to be executed during server startup.
 *
 * more details here: https://nextjs.org/docs/app/building-your-application/optimizing/instrumentation
 */
export async function register() {
  // eslint-disable-next-line turbo/no-undeclared-env-vars
  if (process.env.NEXT_RUNTIME === "nodejs" && !initialized) {
    // Explicit local-preview escape hatch. It is off by default and must never
    // be enabled for a production process that needs background reconciliation.
    if (process.env.DZ23_DISABLE_STARTUP_JOBS === "true") {
      initialized = true;
      return;
    }

    console.log("Registering instrumentation");

    const { EmailQueueService } =
      await import("~/server/service/email-queue-service");
    await EmailQueueService.init();

    /**
     * Send usage data to Stripe
     */
    if (isCloud()) {
      await import("~/server/jobs/usage-job");
    }

    if (process.env.REDIS_URL) {
      const { initDomainVerificationJob } =
        await import("~/server/jobs/domain-verification-job");

      await initDomainVerificationJob();

      // Deletes finished webhook calls older than 30 days, in small batches,
      // nightly. Cloud only: self-hosted installs keep their history until
      // there's a setting to opt in.
      if (isCloud()) {
        await import("~/server/jobs/webhook-cleanup-job");
        const { isStorageConfigured } =
          await import("~/server/service/storage-service");
        if (isStorageConfigured()) {
          const { initMailboxRetentionJob } =
            await import("~/server/jobs/mailbox-retention-job");
          await initMailboxRetentionJob();
        }
      }

      if (process.env.DZ23_POSTFIX_LOG_PATH) {
        await import("~/server/jobs/postfix-log-reconciliation-job");
      }

      await import("~/server/jobs/mail-outbox-reconciliation-job");

      if (
        process.env.DZ23_MAIL_TRANSPORT === "smtp" &&
        process.env.DZ23_DKIM_MASTER_KEY &&
        process.env.DZ23_RSPAMD_DKIM_ROOT &&
        process.env.DZ23_RSPAMD_CONTROLLER_URL
      ) {
        await import("~/server/jobs/rspamd-dkim-reconciliation-job");
      }

      if (process.env.DZ23_MAILBOX_STORE === "stalwart") {
        await import("~/server/jobs/mailbox-send-reconciliation-job");
        await import("~/server/jobs/mailbox-provisioning-reconciliation-job");
      }

      await import("~/server/jobs/mail-role-monitoring-job");
    }

    if (isEmailCleanupEnabled()) {
      await import("~/server/jobs/cleanup-email-bodies");
    }

    const { CampaignSchedulerService } =
      await import("~/server/jobs/campaign-scheduler-job");
    await CampaignSchedulerService.start();

    initialized = true;
  }
}
