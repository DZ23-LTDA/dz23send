-- Persist the non-secret DNS challenge used by the DZ23-owned transport.
-- Existing SES domains remain nullable and keep their legacy verification path.
ALTER TABLE "Domain" ADD COLUMN "verificationToken" TEXT;
