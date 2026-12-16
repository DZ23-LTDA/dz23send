-- CreateTable
CREATE TABLE "InboundMailboxDelivery" (
    "id" TEXT NOT NULL,
    "mailboxId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "storeEmailId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InboundMailboxDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InboundMailboxDelivery_storeEmailId_key" ON "InboundMailboxDelivery"("storeEmailId");
CREATE UNIQUE INDEX "InboundMailboxDelivery_mailboxId_messageId_key" ON "InboundMailboxDelivery"("mailboxId", "messageId");
CREATE INDEX "InboundMailboxDelivery_status_updatedAt_idx" ON "InboundMailboxDelivery"("status", "updatedAt");

-- AddForeignKey
ALTER TABLE "InboundMailboxDelivery" ADD CONSTRAINT "InboundMailboxDelivery_mailboxId_fkey" FOREIGN KEY ("mailboxId") REFERENCES "Mailbox"("id") ON DELETE CASCADE ON UPDATE CASCADE;
