-- CreateTable
CREATE TABLE "DeliveryRecipient" (
    "id" TEXT NOT NULL,
    "emailId" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "address" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "dz23MessageId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTING',
    "transportMessageId" TEXT,
    "queueId" TEXT,
    "errorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeliveryRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryRecipient_emailId_address_kind_attempt_key" ON "DeliveryRecipient"("emailId", "address", "kind", "attempt");
CREATE INDEX "DeliveryRecipient_teamId_status_createdAt_idx" ON "DeliveryRecipient"("teamId", "status", "createdAt");
CREATE INDEX "DeliveryRecipient_queueId_idx" ON "DeliveryRecipient"("queueId");

-- AddForeignKey
ALTER TABLE "DeliveryRecipient" ADD CONSTRAINT "DeliveryRecipient_emailId_fkey" FOREIGN KEY ("emailId") REFERENCES "Email"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DeliveryRecipient" ADD CONSTRAINT "DeliveryRecipient_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
