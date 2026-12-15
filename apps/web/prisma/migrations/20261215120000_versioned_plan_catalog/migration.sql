-- Versioned commercial catalog. Existing subscriptions are attached to the
-- initial snapshot and therefore retain their historical conditions.
CREATE TABLE "PlanCatalogVersion" (
    "id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "effectiveTo" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PlanCatalogVersion_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PlanCatalogVersion_version_key" ON "PlanCatalogVersion"("version");
CREATE INDEX "PlanCatalogVersion_effectiveFrom_effectiveTo_idx" ON "PlanCatalogVersion"("effectiveFrom", "effectiveTo");

CREATE TABLE "PlanCatalogEntry" (
    "id" TEXT NOT NULL,
    "catalogVersionId" TEXT NOT NULL,
    "plan" "Plan" NOT NULL,
    "stripePriceId" TEXT,
    "monthlyPriceCents" INTEGER NOT NULL,
    "includedUnits" INTEGER NOT NULL,
    "unitPriceCents" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PlanCatalogEntry_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PlanCatalogEntry_catalogVersionId_plan_key" ON "PlanCatalogEntry"("catalogVersionId", "plan");
CREATE INDEX "PlanCatalogEntry_stripePriceId_idx" ON "PlanCatalogEntry"("stripePriceId");
ALTER TABLE "PlanCatalogEntry" ADD CONSTRAINT "PlanCatalogEntry_catalogVersionId_fkey" FOREIGN KEY ("catalogVersionId") REFERENCES "PlanCatalogVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "PlanCatalogVersion" ("id", "version", "effectiveFrom")
VALUES ('catalog-v1', 1, TIMESTAMP '2026-01-01 00:00:00');
INSERT INTO "PlanCatalogEntry" ("id", "catalogVersionId", "plan", "stripePriceId", "monthlyPriceCents", "includedUnits", "unitPriceCents")
VALUES
  ('catalog-v1-free', 'catalog-v1', 'FREE', NULL, 0, 3000, 0),
  ('catalog-v1-basic', 'catalog-v1', 'BASIC', NULL, 1000, 25000, 1);

ALTER TABLE "Subscription" ADD COLUMN "catalogVersionId" TEXT;
UPDATE "Subscription" SET "catalogVersionId" = 'catalog-v1' WHERE "catalogVersionId" IS NULL;
CREATE INDEX "Subscription_catalogVersionId_idx" ON "Subscription"("catalogVersionId");
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_catalogVersionId_fkey" FOREIGN KEY ("catalogVersionId") REFERENCES "PlanCatalogVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
