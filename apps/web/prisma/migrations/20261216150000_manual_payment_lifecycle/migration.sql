ALTER TABLE "ManualPayment"
  ADD COLUMN "gracePeriodEndsAt" TIMESTAMP(3),
  ADD COLUMN "refundedAt" TIMESTAMP(3),
  ADD COLUMN "refundReason" TEXT;

CREATE INDEX "ManualPayment_teamId_gracePeriodEndsAt_idx"
  ON "ManualPayment"("teamId", "gracePeriodEndsAt");
