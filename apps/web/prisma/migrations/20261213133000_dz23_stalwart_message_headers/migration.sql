ALTER TABLE "MailboxMessage"
ADD COLUMN "storeMessageId" TEXT;

CREATE INDEX "MailboxMessage_mailboxId_storeMessageId_idx" ON "MailboxMessage"("mailboxId", "storeMessageId");
