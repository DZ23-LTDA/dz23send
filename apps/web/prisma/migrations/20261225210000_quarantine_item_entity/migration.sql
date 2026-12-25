CREATE TYPE "QuarantineStatus" AS ENUM ('QUARANTINED', 'RELEASED', 'RESCANNED', 'REJECTED');

CREATE TABLE "QuarantineItem" (
    "id" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "messageId" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "remoteAddress" TEXT NOT NULL,
    "mailFrom" TEXT,
    "raw" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "QuarantineStatus" NOT NULL DEFAULT 'QUARANTINED',
    "releasedAt" TIMESTAMP(3),
    "rescannedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuarantineItem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "QuarantineItem_teamId_messageId_key" ON "QuarantineItem"("teamId", "messageId");
CREATE INDEX "QuarantineItem_teamId_status_createdAt_idx" ON "QuarantineItem"("teamId", "status", "createdAt");
ALTER TABLE "QuarantineItem" ADD CONSTRAINT "QuarantineItem_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
