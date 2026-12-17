-- CreateEnum
CREATE TYPE "MailboxImportStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED', 'ROLLED_BACK');

-- CreateTable
CREATE TABLE "MailboxImportRun" (
    "id" TEXT NOT NULL,
    "mailboxId" TEXT NOT NULL,
    "sourceFingerprint" TEXT NOT NULL,
    "sourceFolder" TEXT NOT NULL,
    "status" "MailboxImportStatus" NOT NULL DEFAULT 'RUNNING',
    "messageIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "importedCount" INTEGER NOT NULL DEFAULT 0,
    "skippedCount" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "completedAt" TIMESTAMP(3),
    "rolledBackAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MailboxImportRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MailboxImportRun_mailboxId_createdAt_idx" ON "MailboxImportRun"("mailboxId", "createdAt");
CREATE INDEX "MailboxImportRun_mailboxId_status_idx" ON "MailboxImportRun"("mailboxId", "status");

-- AddForeignKey
ALTER TABLE "MailboxImportRun" ADD CONSTRAINT "MailboxImportRun_mailboxId_fkey" FOREIGN KEY ("mailboxId") REFERENCES "Mailbox"("id") ON DELETE CASCADE ON UPDATE CASCADE;
