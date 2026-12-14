-- CreateEnum
CREATE TYPE "EmailQuotaReservationStatus" AS ENUM ('RESERVED', 'COMMITTED', 'SETTLED', 'RELEASED');

-- CreateTable
CREATE TABLE "EmailQuotaReservation" (
    "id" TEXT NOT NULL,
    "emailId" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "domainId" INTEGER NOT NULL,
    "date" TEXT NOT NULL,
    "type" "EmailUsageType" NOT NULL,
    "units" INTEGER NOT NULL,
    "status" "EmailQuotaReservationStatus" NOT NULL DEFAULT 'RESERVED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailQuotaReservation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmailQuotaReservation_emailId_key" ON "EmailQuotaReservation"("emailId");
CREATE INDEX "EmailQuotaReservation_teamId_date_type_status_idx" ON "EmailQuotaReservation"("teamId", "date", "type", "status");

-- AddForeignKey
ALTER TABLE "EmailQuotaReservation" ADD CONSTRAINT "EmailQuotaReservation_emailId_fkey" FOREIGN KEY ("emailId") REFERENCES "Email"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EmailQuotaReservation" ADD CONSTRAINT "EmailQuotaReservation_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
