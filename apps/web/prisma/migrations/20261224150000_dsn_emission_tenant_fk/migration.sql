-- Keep every DSN emission attached to an email owned by the same tenant.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "DsnEmission" d
    JOIN "Email" e ON e."id" = d."emailId"
    WHERE e."teamId" <> d."teamId"
  ) THEN
    RAISE EXCEPTION 'Cannot add DsnEmission tenant foreign key: inconsistent email ownership exists';
  END IF;
END $$;

ALTER TABLE "DsnEmission" DROP CONSTRAINT "DsnEmission_emailId_fkey";

ALTER TABLE "DsnEmission"
  ADD CONSTRAINT "DsnEmission_emailId_teamId_fkey"
  FOREIGN KEY ("emailId", "teamId")
  REFERENCES "Email"("id", "teamId")
  ON DELETE CASCADE ON UPDATE CASCADE;
