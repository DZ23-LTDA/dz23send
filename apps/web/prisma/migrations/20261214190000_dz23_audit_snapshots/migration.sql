ALTER TABLE "AuditLog"
  ADD COLUMN "before" JSONB,
  ADD COLUMN "after" JSONB;
