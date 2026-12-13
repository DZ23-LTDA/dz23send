ALTER TABLE "MailboxMessage"
ADD COLUMN "sendReconcileClaimedAt" TIMESTAMP(3),
ADD COLUMN "sendReconcileAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "sendReconcileLastError" TEXT;

CREATE INDEX "MailboxMessage_send_reconcile_idx"
ON "MailboxMessage"("folder", "sendReconcileClaimedAt", "sendReconcileAttempts");
