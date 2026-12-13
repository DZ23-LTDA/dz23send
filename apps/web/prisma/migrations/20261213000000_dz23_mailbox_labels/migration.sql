-- CreateTable
CREATE TABLE "MailboxLabel" (
    "id" TEXT NOT NULL,
    "mailboxId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MailboxLabel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MailboxMessageLabel" (
    "messageId" TEXT NOT NULL,
    "labelId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MailboxMessageLabel_pkey" PRIMARY KEY ("messageId", "labelId")
);

-- CreateIndex
CREATE UNIQUE INDEX "MailboxLabel_mailboxId_name_key" ON "MailboxLabel"("mailboxId", "name");
CREATE INDEX "MailboxLabel_mailboxId_name_idx" ON "MailboxLabel"("mailboxId", "name");
CREATE INDEX "MailboxMessageLabel_labelId_idx" ON "MailboxMessageLabel"("labelId");

-- AddForeignKey
ALTER TABLE "MailboxLabel" ADD CONSTRAINT "MailboxLabel_mailboxId_fkey" FOREIGN KEY ("mailboxId") REFERENCES "Mailbox"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MailboxMessageLabel" ADD CONSTRAINT "MailboxMessageLabel_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "MailboxMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MailboxMessageLabel" ADD CONSTRAINT "MailboxMessageLabel_labelId_fkey" FOREIGN KEY ("labelId") REFERENCES "MailboxLabel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
