-- CreateEnum
CREATE TYPE "DkimKeyState" AS ENUM ('PENDING', 'ACTIVE', 'RETIRED');

-- CreateTable
CREATE TABLE "DkimKey" (
    "id" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "domainId" INTEGER NOT NULL,
    "selector" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "state" "DkimKeyState" NOT NULL DEFAULT 'PENDING',
    "publicKey" TEXT NOT NULL,
    "privateKeyCiphertext" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activatedAt" TIMESTAMP(3),
    "retiredAt" TIMESTAMP(3),

    CONSTRAINT "DkimKey_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DkimKey_domainId_selector_version_key" ON "DkimKey"("domainId", "selector", "version");
CREATE INDEX "DkimKey_teamId_domainId_state_idx" ON "DkimKey"("teamId", "domainId", "state");

-- AddForeignKey
ALTER TABLE "DkimKey" ADD CONSTRAINT "DkimKey_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DkimKey" ADD CONSTRAINT "DkimKey_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "Domain"("id") ON DELETE CASCADE ON UPDATE CASCADE;
