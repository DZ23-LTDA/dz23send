-- CreateEnum
CREATE TYPE "ProductModule" AS ENUM ('SEND', 'FORWARD', 'MAILBOX');

-- CreateTable
CREATE TABLE "TeamModuleEntitlement" (
    "id" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "module" "ProductModule" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "stripePriceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamModuleEntitlement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TeamModuleEntitlement_teamId_module_key" ON "TeamModuleEntitlement"("teamId", "module");
CREATE INDEX "TeamModuleEntitlement_teamId_enabled_idx" ON "TeamModuleEntitlement"("teamId", "enabled");

-- AddForeignKey
ALTER TABLE "TeamModuleEntitlement" ADD CONSTRAINT "TeamModuleEntitlement_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
