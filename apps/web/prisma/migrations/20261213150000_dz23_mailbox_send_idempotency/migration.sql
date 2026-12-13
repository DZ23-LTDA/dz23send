ALTER TABLE "Email" ADD COLUMN "mailboxSendKey" TEXT;

ALTER TABLE "MailboxMessage" ADD COLUMN "sendKey" TEXT,
ADD COLUMN "outboundEmailId" TEXT;

CREATE UNIQUE INDEX "Email_teamId_mailboxSendKey_key"
ON "Email"("teamId", "mailboxSendKey");

CREATE UNIQUE INDEX "MailboxMessage_outboundEmailId_key"
ON "MailboxMessage"("outboundEmailId");

CREATE UNIQUE INDEX "MailboxMessage_mailboxId_sendKey_key"
ON "MailboxMessage"("mailboxId", "sendKey");
