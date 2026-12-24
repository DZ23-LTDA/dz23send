-- Keep every domain-restricted API key attached to a domain owned by the same tenant.
-- Existing inconsistencies are a hard migration failure; this migration never repairs
-- or reassigns rows implicitly.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "ApiKey" k
    JOIN "Domain" d ON d."id" = k."domainId"
    WHERE d."teamId" <> k."teamId"
  ) THEN
    RAISE EXCEPTION 'Cannot add ApiKey tenant foreign key: inconsistent team/domain ownership exists';
  END IF;
END $$;

ALTER TABLE "ApiKey" DROP CONSTRAINT "ApiKey_domainId_fkey";

ALTER TABLE "ApiKey"
  ADD CONSTRAINT "ApiKey_domainId_teamId_fkey"
  FOREIGN KEY ("domainId", "teamId")
  REFERENCES "Domain"("id", "teamId")
  ON DELETE RESTRICT ON UPDATE CASCADE;
