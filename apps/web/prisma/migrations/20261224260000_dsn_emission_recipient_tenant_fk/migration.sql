-- Keep every DSN emission attached to a delivery recipient owned by the same tenant.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "DsnEmission" d
    JOIN "DeliveryRecipient" r ON r."id" = d."deliveryRecipientId"
    WHERE r."teamId" <> d."teamId"
  ) THEN
    RAISE EXCEPTION 'Cannot add DsnEmission recipient tenant foreign key: inconsistent recipient ownership exists';
  END IF;
END $$;

CREATE UNIQUE INDEX "DeliveryRecipient_id_teamId_key"
  ON "DeliveryRecipient"("id", "teamId");

ALTER TABLE "DsnEmission" DROP CONSTRAINT "DsnEmission_deliveryRecipientId_fkey";

CREATE UNIQUE INDEX "DsnEmission_deliveryRecipientId_teamId_key"
  ON "DsnEmission"("deliveryRecipientId", "teamId");

ALTER TABLE "DsnEmission"
  ADD CONSTRAINT "DsnEmission_deliveryRecipientId_teamId_fkey"
  FOREIGN KEY ("deliveryRecipientId", "teamId")
  REFERENCES "DeliveryRecipient"("id", "teamId")
  ON DELETE CASCADE ON UPDATE CASCADE;
