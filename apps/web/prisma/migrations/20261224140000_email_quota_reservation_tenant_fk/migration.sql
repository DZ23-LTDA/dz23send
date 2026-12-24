-- Keep every quota reservation attached to an email owned by the same tenant.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "EmailQuotaReservation" q
    JOIN "Email" e ON e."id" = q."emailId"
    WHERE e."teamId" <> q."teamId"
  ) THEN
    RAISE EXCEPTION 'Cannot add EmailQuotaReservation tenant foreign key: inconsistent email ownership exists';
  END IF;
END $$;

ALTER TABLE "EmailQuotaReservation" DROP CONSTRAINT "EmailQuotaReservation_emailId_fkey";

ALTER TABLE "EmailQuotaReservation"
  ADD CONSTRAINT "EmailQuotaReservation_emailId_teamId_fkey"
  FOREIGN KEY ("emailId", "teamId")
  REFERENCES "Email"("id", "teamId")
  ON DELETE CASCADE ON UPDATE CASCADE;
