-- Keep an email attached only to a domain owned by the same tenant.
-- Existing inconsistent data must be repaired before this constraint is applied.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "Email" AS e
    INNER JOIN "Domain" AS d ON d."id" = e."domainId"
    WHERE e."domainId" IS NOT NULL
      AND d."teamId" <> e."teamId"
  ) THEN
    RAISE EXCEPTION 'Email domain ownership mismatch: repair rows before applying Email_domainId_teamId_fkey';
  END IF;
END $$;

ALTER TABLE "Email"
  ADD CONSTRAINT "Email_domainId_teamId_fkey"
  FOREIGN KEY ("domainId", "teamId")
  REFERENCES "Domain"("id", "teamId")
  ON DELETE RESTRICT
  ON UPDATE CASCADE;
