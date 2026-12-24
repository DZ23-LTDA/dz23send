-- Keep an email attached only to an API key owned by the same tenant.
-- Existing mismatches and orphan references must be repaired first.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "Email" AS e
    LEFT JOIN "ApiKey" AS k ON k."id" = e."apiId"
    WHERE e."apiId" IS NOT NULL
      AND (k."id" IS NULL OR k."teamId" <> e."teamId")
  ) THEN
    RAISE EXCEPTION 'Email API key ownership mismatch or orphan: repair rows before applying Email_apiId_teamId_fkey';
  END IF;
END $$;

-- PostgreSQL requires the referenced column pair to have a unique constraint.
-- The pair is redundant with ApiKey.id for lookup purposes but is required by
-- the tenant-scoped foreign-key contract represented in Prisma.
ALTER TABLE "ApiKey"
  ADD CONSTRAINT "ApiKey_id_teamId_key"
  UNIQUE ("id", "teamId");

ALTER TABLE "Email"
  ADD CONSTRAINT "Email_apiId_teamId_fkey"
  FOREIGN KEY ("apiId", "teamId")
  REFERENCES "ApiKey"("id", "teamId")
  ON DELETE RESTRICT
  ON UPDATE CASCADE;
