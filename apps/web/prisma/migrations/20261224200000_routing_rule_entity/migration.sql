-- Expand phase for ARC-009 RoutingRule.
CREATE TYPE "RoutingRuleAction" AS ENUM ('FORWARD');

CREATE TABLE "RoutingRule" (
    "id" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "aliasId" TEXT NOT NULL,
    "destinationId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "precedence" INTEGER NOT NULL,
    "action" "RoutingRuleAction" NOT NULL DEFAULT 'FORWARD',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RoutingRule_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RoutingRule_aliasId_teamId_version_precedence_key"
    ON "RoutingRule"("aliasId", "teamId", "version", "precedence");
CREATE UNIQUE INDEX "RoutingRule_aliasId_destinationId_teamId_version_key"
    ON "RoutingRule"("aliasId", "destinationId", "teamId", "version");
CREATE INDEX "RoutingRule_teamId_aliasId_enabled_precedence_idx"
    ON "RoutingRule"("teamId", "aliasId", "enabled", "precedence");

INSERT INTO "RoutingRule" (
    "id", "teamId", "aliasId", "destinationId", "version", "precedence",
    "action", "enabled", "createdAt", "updatedAt"
)
SELECT
    'legacy-routing-rule-' || ad."aliasId" || '-' || ad."destinationId",
    ad."teamId", ad."aliasId", ad."destinationId", 1,
    row_number() OVER (
      PARTITION BY ad."aliasId", ad."teamId"
      ORDER BY ad."createdAt", ad."destinationId"
    ) - 1,
    'FORWARD'::"RoutingRuleAction", true, ad."createdAt", ad."createdAt"
FROM "AliasDestination" ad
ON CONFLICT ("aliasId", "destinationId", "teamId", "version") DO NOTHING;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "RoutingRule" rr
    LEFT JOIN "Team" t ON t."id" = rr."teamId" WHERE t."id" IS NULL
  ) THEN RAISE EXCEPTION 'RoutingRule contains orphan team ids'; END IF;
  IF EXISTS (
    SELECT 1 FROM "RoutingRule" rr
    LEFT JOIN "Alias" a ON a."id" = rr."aliasId" AND a."teamId" = rr."teamId"
    WHERE a."id" IS NULL
  ) THEN RAISE EXCEPTION 'RoutingRule contains cross-tenant aliases'; END IF;
  IF EXISTS (
    SELECT 1 FROM "RoutingRule" rr
    LEFT JOIN "ForwardingDestination" d
      ON d."id" = rr."destinationId" AND d."teamId" = rr."teamId"
    WHERE d."id" IS NULL
  ) THEN RAISE EXCEPTION 'RoutingRule contains cross-tenant destinations'; END IF;
END $$;

ALTER TABLE "RoutingRule"
    ADD CONSTRAINT "RoutingRule_teamId_fkey"
    FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoutingRule"
    ADD CONSTRAINT "RoutingRule_aliasId_teamId_fkey"
    FOREIGN KEY ("aliasId", "teamId") REFERENCES "Alias"("id", "teamId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoutingRule"
    ADD CONSTRAINT "RoutingRule_destinationId_teamId_fkey"
    FOREIGN KEY ("destinationId", "teamId")
    REFERENCES "ForwardingDestination"("id", "teamId") ON DELETE CASCADE ON UPDATE CASCADE;
