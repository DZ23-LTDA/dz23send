-- CreateTable
CREATE TABLE "DsnEmission" (
    "id" TEXT NOT NULL,
    "deliveryRecipientId" TEXT NOT NULL,
    "emailId" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "attempt" INTEGER NOT NULL,
    "decision" TEXT NOT NULL,
    "reason" TEXT,
    "transportMessageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DsnEmission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DsnEmission_deliveryRecipientId_key" ON "DsnEmission"("deliveryRecipientId");
CREATE INDEX "DsnEmission_teamId_createdAt_idx" ON "DsnEmission"("teamId", "createdAt");
CREATE INDEX "DsnEmission_emailId_attempt_idx" ON "DsnEmission"("emailId", "attempt");

-- AddForeignKey
ALTER TABLE "DsnEmission" ADD CONSTRAINT "DsnEmission_deliveryRecipientId_fkey" FOREIGN KEY ("deliveryRecipientId") REFERENCES "DeliveryRecipient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DsnEmission" ADD CONSTRAINT "DsnEmission_emailId_fkey" FOREIGN KEY ("emailId") REFERENCES "Email"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DsnEmission" ADD CONSTRAINT "DsnEmission_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
