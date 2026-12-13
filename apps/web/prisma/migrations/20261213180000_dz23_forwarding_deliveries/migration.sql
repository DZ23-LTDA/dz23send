-- CreateTable
CREATE TABLE "ForwardingDelivery" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "destinationId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMP(3),
    "processedAt" TIMESTAMP(3),
    "transportId" TEXT,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ForwardingDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ForwardingDelivery_messageId_destinationId_key" ON "ForwardingDelivery"("messageId", "destinationId");
CREATE INDEX "ForwardingDelivery_status_availableAt_idx" ON "ForwardingDelivery"("status", "availableAt");
CREATE INDEX "ForwardingDelivery_teamId_status_createdAt_idx" ON "ForwardingDelivery"("teamId", "status", "createdAt");
CREATE INDEX "ForwardingDelivery_destinationId_status_createdAt_idx" ON "ForwardingDelivery"("destinationId", "status", "createdAt");

-- AddForeignKey
ALTER TABLE "ForwardingDelivery" ADD CONSTRAINT "ForwardingDelivery_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ForwardingDelivery" ADD CONSTRAINT "ForwardingDelivery_destinationId_fkey" FOREIGN KEY ("destinationId") REFERENCES "ForwardingDestination"("id") ON DELETE SET NULL ON UPDATE CASCADE;
