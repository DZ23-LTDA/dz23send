-- Manual billing contingency is idempotent by operator reference and does not
-- create or require a Stripe customer/event.
CREATE TABLE "ManualPayment" (
    "id" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "reference" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'BRL',
    "plan" "Plan" NOT NULL,
    "modules" "ProductModule"[] NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    "createdByUserId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ManualPayment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ManualPayment_reference_key" ON "ManualPayment"("reference");
CREATE INDEX "ManualPayment_teamId_status_periodEnd_idx" ON "ManualPayment"("teamId", "status", "periodEnd");
CREATE INDEX "ManualPayment_teamId_createdAt_idx" ON "ManualPayment"("teamId", "createdAt");
ALTER TABLE "ManualPayment" ADD CONSTRAINT "ManualPayment_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
