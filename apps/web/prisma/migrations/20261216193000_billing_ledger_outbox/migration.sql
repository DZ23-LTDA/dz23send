-- Durable, idempotent confirmation ledger for Stripe and manual billing.
CREATE TABLE "BillingLedgerEntry" (
    "id" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'BRL',
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BillingLedgerEntry_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "BillingLedgerEntry_teamId_idempotencyKey_key"
  ON "BillingLedgerEntry"("teamId", "idempotencyKey");
CREATE UNIQUE INDEX "BillingLedgerEntry_teamId_source_sourceId_kind_key"
  ON "BillingLedgerEntry"("teamId", "source", "sourceId", "kind");
CREATE INDEX "BillingLedgerEntry_teamId_createdAt_idx"
  ON "BillingLedgerEntry"("teamId", "createdAt");
ALTER TABLE "BillingLedgerEntry"
  ADD CONSTRAINT "BillingLedgerEntry_teamId_fkey"
  FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
