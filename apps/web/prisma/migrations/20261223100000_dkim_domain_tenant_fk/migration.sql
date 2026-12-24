-- Keep every DKIM key attached to a domain owned by the same tenant.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "DkimKey" k
    JOIN "Domain" d ON d."id" = k."domainId"
    WHERE d."teamId" <> k."teamId"
  ) THEN
    RAISE EXCEPTION 'Cannot add DkimKey tenant foreign key: inconsistent team/domain ownership exists';
  END IF;
END $$;

CREATE UNIQUE INDEX "Domain_id_teamId_key" ON "Domain"("id", "teamId");

ALTER TABLE "DkimKey" DROP CONSTRAINT "DkimKey_domainId_fkey";

ALTER TABLE "DkimKey"
  ADD CONSTRAINT "DkimKey_domainId_teamId_fkey"
  FOREIGN KEY ("domainId", "teamId")
  REFERENCES "Domain"("id", "teamId")
  ON DELETE CASCADE ON UPDATE CASCADE;
