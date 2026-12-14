CREATE TYPE "SearchIndexStatus" AS ENUM ('READY', 'REBUILDING', 'FAILED');

CREATE TABLE "SearchIndexState" (
    "id" TEXT NOT NULL,
    "mailboxId" TEXT NOT NULL,
    "status" "SearchIndexStatus" NOT NULL DEFAULT 'READY',
    "indexedMessageCount" INTEGER NOT NULL DEFAULT 0,
    "cursor" TEXT,
    "lastIndexedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SearchIndexState_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SearchIndexState_mailboxId_key" ON "SearchIndexState"("mailboxId");
CREATE INDEX "SearchIndexState_status_updatedAt_idx" ON "SearchIndexState"("status", "updatedAt");

ALTER TABLE "SearchIndexState" ADD CONSTRAINT "SearchIndexState_mailboxId_fkey"
  FOREIGN KEY ("mailboxId") REFERENCES "Mailbox"("id") ON DELETE CASCADE ON UPDATE CASCADE;
