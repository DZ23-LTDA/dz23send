-- Keep every campaign attached only to a domain owned by its tenant.
-- Campaigns retain their sending-domain provenance, so domain deletion is
-- intentionally restricted while a campaign references it.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "Campaign" AS c
    LEFT JOIN "Domain" AS d ON d."id" = c."domainId"
    WHERE d."id" IS NULL
       OR d."teamId" <> c."teamId"
  ) THEN
    RAISE EXCEPTION 'Campaign domain ownership mismatch or orphan: repair rows before applying Campaign_domainId_teamId_fkey';
  END IF;
END $$;

ALTER TABLE "Campaign"
  ADD CONSTRAINT "Campaign_domainId_teamId_fkey"
  FOREIGN KEY ("domainId", "teamId")
  REFERENCES "Domain"("id", "teamId")
  ON DELETE RESTRICT
  ON UPDATE CASCADE;
