ALTER TABLE "MailboxMessage" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "MailboxMessage" ADD COLUMN "legalHold" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "MailboxMessage_mailboxId_folder_deletedAt_legalHold_idx" ON "MailboxMessage"("mailboxId", "folder", "deletedAt", "legalHold");
