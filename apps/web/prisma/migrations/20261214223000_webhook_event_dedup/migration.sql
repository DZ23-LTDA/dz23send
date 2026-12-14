ALTER TABLE "WebhookCall" ADD COLUMN "eventId" TEXT;

CREATE UNIQUE INDEX "WebhookCall_webhookId_eventId_key"
ON "WebhookCall"("webhookId", "eventId");
