-- Idempotency records are tenant-owned and must not become orphaned rows.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "ApiIdempotencyRecord" r
    LEFT JOIN "Team" t ON t."id" = r."teamId"
    WHERE t."id" IS NULL
  ) THEN
    RAISE EXCEPTION 'Cannot add ApiIdempotencyRecord team foreign key: missing team exists';
  END IF;
END $$;

ALTER TABLE "ApiIdempotencyRecord"
  ADD CONSTRAINT "ApiIdempotencyRecord_teamId_fkey"
  FOREIGN KEY ("teamId") REFERENCES "Team"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
