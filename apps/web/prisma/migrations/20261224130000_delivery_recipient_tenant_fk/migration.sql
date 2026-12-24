-- Keep every delivery recipient attached to an email owned by the same tenant.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "DeliveryRecipient" r
    JOIN "Email" e ON e."id" = r."emailId"
    WHERE e."teamId" <> r."teamId"
  ) THEN
    RAISE EXCEPTION 'Cannot add DeliveryRecipient tenant foreign key: inconsistent email ownership exists';
  END IF;
END $$;

ALTER TABLE "DeliveryRecipient" DROP CONSTRAINT "DeliveryRecipient_emailId_fkey";

ALTER TABLE "DeliveryRecipient"
  ADD CONSTRAINT "DeliveryRecipient_emailId_teamId_fkey"
  FOREIGN KEY ("emailId", "teamId")
  REFERENCES "Email"("id", "teamId")
  ON DELETE CASCADE ON UPDATE CASCADE;
