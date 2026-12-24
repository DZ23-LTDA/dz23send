-- Keep every sanitized authentication report attached to a domain owned by
-- the same tenant. Existing inconsistent rows abort the migration safely.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "MailAuthReport" r
    JOIN "Domain" d ON d."id" = r."domainId"
    WHERE d."teamId" <> r."teamId"
  ) THEN
    RAISE EXCEPTION 'Cannot add MailAuthReport domain tenant foreign key: inconsistent domain ownership exists';
  END IF;
END $$;

ALTER TABLE "MailAuthReport" DROP CONSTRAINT "MailAuthReport_domainId_fkey";

ALTER TABLE "MailAuthReport"
  ADD CONSTRAINT "MailAuthReport_domainId_teamId_fkey"
  FOREIGN KEY ("domainId", "teamId")
  REFERENCES "Domain"("id", "teamId")
  ON DELETE CASCADE ON UPDATE CASCADE;
