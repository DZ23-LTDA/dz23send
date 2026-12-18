-- Extend the existing tenant-scoped idempotency record for non-email API
-- resources. Existing email records remain compatible and keep emailIds.
ALTER TABLE "ApiIdempotencyRecord"
  ADD COLUMN IF NOT EXISTS "operation" TEXT,
  ADD COLUMN IF NOT EXISTS "response" JSONB;

CREATE INDEX IF NOT EXISTS "ApiIdempotencyRecord_teamId_operation_idx"
  ON "ApiIdempotencyRecord"("teamId", "operation");
