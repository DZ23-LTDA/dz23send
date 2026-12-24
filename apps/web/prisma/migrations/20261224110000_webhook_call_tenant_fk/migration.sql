-- Keep every webhook delivery attempt attached to a webhook owned by the same tenant.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "WebhookCall" c
    JOIN "Webhook" w ON w."id" = c."webhookId"
    WHERE w."teamId" <> c."teamId"
  ) THEN
    RAISE EXCEPTION 'Cannot add WebhookCall tenant foreign key: inconsistent webhook ownership exists';
  END IF;
END $$;

CREATE UNIQUE INDEX "Webhook_id_teamId_key" ON "Webhook"("id", "teamId");

ALTER TABLE "WebhookCall" DROP CONSTRAINT "WebhookCall_webhookId_fkey";

ALTER TABLE "WebhookCall"
  ADD CONSTRAINT "WebhookCall_webhookId_teamId_fkey"
  FOREIGN KEY ("webhookId", "teamId")
  REFERENCES "Webhook"("id", "teamId")
  ON DELETE CASCADE ON UPDATE CASCADE;
