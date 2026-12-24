-- Keep alias links, forwarding deliveries and quota reservations inside one tenant.
-- Existing inconsistencies are a hard migration failure; this migration never
-- reassigns a destination or delivery implicitly.
ALTER TABLE "AliasDestination" ADD COLUMN "teamId" INTEGER;

UPDATE "AliasDestination" link
SET "teamId" = a."teamId"
FROM "Alias" a
WHERE a."id" = link."aliasId";

ALTER TABLE "ForwardingDelivery" ADD COLUMN "destinationTeamId" INTEGER;

UPDATE "ForwardingDelivery" delivery
SET "destinationTeamId" = destination."teamId"
FROM "ForwardingDestination" destination
WHERE destination."id" = delivery."destinationId";

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "AliasDestination" link
    JOIN "Alias" a ON a."id" = link."aliasId"
    JOIN "ForwardingDestination" d ON d."id" = link."destinationId"
    WHERE a."teamId" <> d."teamId"
       OR a."teamId" <> link."teamId"
  ) THEN
    RAISE EXCEPTION 'Cannot add forwarding tenant foreign keys: inconsistent alias link ownership exists';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "ForwardingDelivery" delivery
    JOIN "ForwardingDestination" destination
      ON destination."id" = delivery."destinationId"
    WHERE delivery."destinationId" IS NOT NULL
      AND (
        destination."teamId" <> delivery."teamId"
        OR destination."teamId" <> delivery."destinationTeamId"
      )
  ) THEN
    RAISE EXCEPTION 'Cannot add forwarding tenant foreign keys: inconsistent delivery ownership exists';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "ForwardingQuotaReservation" reservation
    JOIN "ForwardingDelivery" delivery
      ON delivery."id" = reservation."deliveryId"
    WHERE delivery."teamId" <> reservation."teamId"
  ) THEN
    RAISE EXCEPTION 'Cannot add forwarding tenant foreign keys: inconsistent quota reservation ownership exists';
  END IF;
END $$;

ALTER TABLE "AliasDestination" ALTER COLUMN "teamId" SET NOT NULL;

CREATE UNIQUE INDEX "Alias_id_teamId_key" ON "Alias"("id", "teamId");
CREATE UNIQUE INDEX "ForwardingDestination_id_teamId_key"
  ON "ForwardingDestination"("id", "teamId");
CREATE UNIQUE INDEX "ForwardingDelivery_id_teamId_key"
  ON "ForwardingDelivery"("id", "teamId");

ALTER TABLE "AliasDestination" DROP CONSTRAINT IF EXISTS "AliasDestination_aliasId_fkey";
ALTER TABLE "AliasDestination" DROP CONSTRAINT IF EXISTS "AliasDestination_destinationId_fkey";
ALTER TABLE "AliasDestination"
  ADD CONSTRAINT "AliasDestination_aliasId_teamId_fkey"
  FOREIGN KEY ("aliasId", "teamId")
  REFERENCES "Alias"("id", "teamId")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AliasDestination"
  ADD CONSTRAINT "AliasDestination_destinationId_teamId_fkey"
  FOREIGN KEY ("destinationId", "teamId")
  REFERENCES "ForwardingDestination"("id", "teamId")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ForwardingDelivery" DROP CONSTRAINT IF EXISTS "ForwardingDelivery_destinationId_fkey";
ALTER TABLE "ForwardingDelivery"
  ADD CONSTRAINT "ForwardingDelivery_destination_pair_check"
  CHECK (("destinationId" IS NULL) = ("destinationTeamId" IS NULL));
ALTER TABLE "ForwardingDelivery"
  ADD CONSTRAINT "ForwardingDelivery_destinationId_teamId_fkey"
  FOREIGN KEY ("destinationId", "destinationTeamId")
  REFERENCES "ForwardingDestination"("id", "teamId")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ForwardingQuotaReservation" DROP CONSTRAINT IF EXISTS "ForwardingQuotaReservation_deliveryId_fkey";
ALTER TABLE "ForwardingQuotaReservation"
  ADD CONSTRAINT "ForwardingQuotaReservation_deliveryId_teamId_fkey"
  FOREIGN KEY ("deliveryId", "teamId")
  REFERENCES "ForwardingDelivery"("id", "teamId")
  ON DELETE CASCADE ON UPDATE CASCADE;
