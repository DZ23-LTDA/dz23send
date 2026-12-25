-- Expand-only migration: durable local revocation prevents late provider
-- events from restoring access after a refund or terminal cancellation.
ALTER TABLE "Subscription"
  ADD COLUMN "revokedAt" TIMESTAMP(3),
  ADD COLUMN "revocationReason" TEXT;

CREATE INDEX "Subscription_teamId_revokedAt_idx"
  ON "Subscription"("teamId", "revokedAt");
