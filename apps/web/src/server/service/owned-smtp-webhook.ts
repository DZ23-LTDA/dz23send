import { logger } from "../logger/log";

export type OwnedSmtpSentWebhookInput = {
  teamId: number;
  emailId: string;
  from: string;
  to: string[];
  campaignId: string | null;
  contactId: string | null;
  domainId: number | null;
  subject: string;
  transportMessageId: string;
};

/**
 * Publishes the canonical sent event after the SMTP acceptance is durable.
 * Webhook dispatch is deliberately isolated from delivery state: a dispatcher
 * outage must not turn an accepted message into a failed delivery.
 */
export async function emitOwnedSmtpSentWebhook(
  input: OwnedSmtpSentWebhookInput,
) {
  try {
    const { WebhookService } = await import("./webhook-service");
    await WebhookService.emit(
      input.teamId,
      "email.sent",
      {
        id: input.emailId,
        status: "SENT",
        from: input.from,
        to: input.to,
        occurredAt: new Date().toISOString(),
        campaignId: input.campaignId,
        contactId: input.contactId,
        domainId: input.domainId,
        subject: input.subject,
        metadata: {
          transport: "smtp",
          transportMessageId: input.transportMessageId,
        },
      },
      { domainId: input.domainId },
    );
  } catch (error) {
    logger.error(
      { error, emailId: input.emailId },
      "[OwnedSmtpWebhook]: Failed to emit owned SMTP sent webhook",
    );
  }
}
