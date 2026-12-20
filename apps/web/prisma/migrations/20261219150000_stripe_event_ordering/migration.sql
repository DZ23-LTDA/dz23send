ALTER TABLE "StripeEvent" ADD COLUMN "providerCreatedAt" TIMESTAMP(3);

CREATE INDEX "StripeEvent_customerId_providerCreatedAt_idx"
ON "StripeEvent"("customerId", "providerCreatedAt");
