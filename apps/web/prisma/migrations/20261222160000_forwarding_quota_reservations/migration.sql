CREATE TYPE "ForwardingQuotaReservationStatus" AS ENUM ('RESERVED', 'SETTLED', 'RELEASED');

CREATE TABLE "ForwardingQuotaReservation" (
    "id" TEXT NOT NULL,
    "deliveryId" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "messageId" TEXT NOT NULL,
    "destinationId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "units" INTEGER NOT NULL DEFAULT 1,
    "status" "ForwardingQuotaReservationStatus" NOT NULL DEFAULT 'RESERVED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ForwardingQuotaReservation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ForwardingQuotaReservation_deliveryId_key" ON "ForwardingQuotaReservation"("deliveryId");
CREATE UNIQUE INDEX "ForwardingQuotaReservation_teamId_messageId_destinationId_key" ON "ForwardingQuotaReservation"("teamId", "messageId", "destinationId");
CREATE INDEX "ForwardingQuotaReservation_teamId_date_status_idx" ON "ForwardingQuotaReservation"("teamId", "date", "status");

ALTER TABLE "ForwardingQuotaReservation" ADD CONSTRAINT "ForwardingQuotaReservation_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "ForwardingDelivery"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ForwardingQuotaReservation" ADD CONSTRAINT "ForwardingQuotaReservation_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
