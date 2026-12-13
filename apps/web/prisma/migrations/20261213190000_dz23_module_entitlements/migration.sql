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

-- Preserve the existing free sending behavior while making the three
-- commercial modules explicit for tenants that predate this table.
INSERT INTO "TeamModuleEntitlement" ("id", "teamId", "module", "enabled", "createdAt", "updatedAt")
SELECT concat('legacy-', t."id", '-', modules."module"),
       t."id",
       modules."module"::"ProductModule",
       modules."module" = 'SEND',
       CURRENT_TIMESTAMP,
       CURRENT_TIMESTAMP
FROM "Team" t
CROSS JOIN (VALUES ('SEND'), ('FORWARD'), ('MAILBOX')) AS modules("module")
ON CONFLICT ("teamId", "module") DO NOTHING;
