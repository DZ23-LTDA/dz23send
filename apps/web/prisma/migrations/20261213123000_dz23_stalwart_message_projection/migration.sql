ALTER TABLE "MailboxMessage"
ADD COLUMN "storeEmailId" TEXT,
ADD COLUMN "storeThreadId" TEXT;

CREATE UNIQUE INDEX "MailboxMessage_storeEmailId_key" ON "MailboxMessage"("storeEmailId");
CREATE INDEX "MailboxMessage_mailboxId_storeEmailId_idx" ON "MailboxMessage"("mailboxId", "storeEmailId");
