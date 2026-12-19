export const SES_WEBHOOK_QUEUE = "ses-webhook";
export const CAMPAIGN_MAIL_PROCESSING_QUEUE = "campaign-emails-processing";
export const CONTACT_BULK_ADD_QUEUE = "contact-bulk-add";
export const CAMPAIGN_BATCH_QUEUE = "campaign-batch";
export const CAMPAIGN_SCHEDULER_QUEUE = "campaign-scheduler";
export const DOMAIN_VERIFICATION_QUEUE = "domain-verification";
export const WEBHOOK_DISPATCH_QUEUE = "webhook-dispatch";
export const WEBHOOK_CLEANUP_QUEUE = "webhook-cleanup";
export const POSTFIX_LOG_RECONCILIATION_QUEUE = "postfix-log-reconciliation";
export const MAIL_OUTBOX_RECONCILIATION_QUEUE = "mail-outbox-reconciliation";
export const MAILBOX_SEND_RECONCILIATION_QUEUE = "mailbox-send-reconciliation";
export const MAILBOX_PROVISIONING_RECONCILIATION_QUEUE =
  "mailbox-provisioning-reconciliation";
export const MAIL_ROLE_MONITORING_QUEUE = "mail-role-monitoring";
export const MAILBOX_RETENTION_QUEUE = "mailbox-retention";
export const RSPAMD_DKIM_RECONCILIATION_QUEUE = "rspamd-dkim-reconciliation";

export const DEFAULT_QUEUE_OPTIONS = {
  removeOnComplete: true,
  removeOnFail: {
    age: 30 * 24 * 3600, // 30 days
  },
};
