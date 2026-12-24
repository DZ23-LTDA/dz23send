-- Cumulated metrics are durable domain history and must remain tenant-scoped.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "CumulatedMetrics" m
    LEFT JOIN "Team" t ON t."id" = m."teamId"
    WHERE t."id" IS NULL
  ) THEN
    RAISE EXCEPTION 'Cannot add CumulatedMetrics team foreign key: missing team exists';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "CumulatedMetrics" m
    LEFT JOIN "Domain" d ON d."id" = m."domainId"
    WHERE d."id" IS NULL OR d."teamId" <> m."teamId"
  ) THEN
    RAISE EXCEPTION 'Cannot add CumulatedMetrics domain foreign key: inconsistent tenant ownership exists';
  END IF;
END $$;

ALTER TABLE "CumulatedMetrics"
  ADD CONSTRAINT "CumulatedMetrics_teamId_fkey"
  FOREIGN KEY ("teamId") REFERENCES "Team"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CumulatedMetrics"
  ADD CONSTRAINT "CumulatedMetrics_domainId_teamId_fkey"
  FOREIGN KEY ("domainId", "teamId") REFERENCES "Domain"("id", "teamId")
  ON DELETE RESTRICT ON UPDATE CASCADE;
