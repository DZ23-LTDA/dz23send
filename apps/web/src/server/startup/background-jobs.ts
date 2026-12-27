import { isCloud, isEmailCleanupEnabled } from "~/utils/common";

/**
 * Starts the server-side jobs that are intentionally loaded only after the
 * lightweight Next.js instrumentation boundary has initialized. Keeping this
 * graph out of instrumentation makes local page previews responsive while
 * preserving the default production startup behavior.
 */
export async function startBackgroundJobs() {
  const { EmailQueueService } =
    await import("~/server/service/email-queue-service");
  await EmailQueueService.init();

  if (isCloud()) {
    await import("~/server/jobs/usage-job");

    if (process.env.STRIPE_SECRET_KEY && process.env.REDIS_URL) {
      await import("~/server/jobs/stripe-reconciliation-job");
    }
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
}
