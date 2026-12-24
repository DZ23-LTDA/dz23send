-- Keep quota history attached to a domain owned by the same tenant.
-- Restrict deletion: quota history is audit data and must not disappear silently.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "DailyEmailUsage" u
    LEFT JOIN "Domain" d ON d."id" = u."domainId"
    WHERE d."id" IS NULL OR d."teamId" <> u."teamId"
  ) THEN
    RAISE EXCEPTION 'Cannot add DailyEmailUsage domain foreign key: inconsistent tenant ownership exists';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "EmailQuotaReservation" q
    LEFT JOIN "Domain" d ON d."id" = q."domainId"
    WHERE d."id" IS NULL OR d."teamId" <> q."teamId"
  ) THEN
    RAISE EXCEPTION 'Cannot add EmailQuotaReservation domain foreign key: inconsistent tenant ownership exists';
  END IF;
END $$;

ALTER TABLE "DailyEmailUsage"
  ADD CONSTRAINT "DailyEmailUsage_domainId_teamId_fkey"
  FOREIGN KEY ("domainId", "teamId")
  REFERENCES "Domain"("id", "teamId")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "EmailQuotaReservation"
  ADD CONSTRAINT "EmailQuotaReservation_domainId_teamId_fkey"
  FOREIGN KEY ("domainId", "teamId")
  REFERENCES "Domain"("id", "teamId")
  ON DELETE RESTRICT ON UPDATE CASCADE;
