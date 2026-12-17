CREATE TYPE "MxCutoverState" AS ENUM ('PLANNED', 'PARALLEL', 'ACTIVE', 'ROLLED_BACK');

CREATE TABLE "MxCutoverPlan" (
    "id" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "domain" TEXT NOT NULL,
    "previousMx" JSONB NOT NULL,
    "candidateMx" JSONB NOT NULL,
    "state" "MxCutoverState" NOT NULL DEFAULT 'PLANNED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MxCutoverPlan_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MxCutoverPlan_teamId_state_idx" ON "MxCutoverPlan"("teamId", "state");
CREATE INDEX "MxCutoverPlan_teamId_domain_idx" ON "MxCutoverPlan"("teamId", "domain");

ALTER TABLE "MxCutoverPlan" ADD CONSTRAINT "MxCutoverPlan_teamId_fkey"
  FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
