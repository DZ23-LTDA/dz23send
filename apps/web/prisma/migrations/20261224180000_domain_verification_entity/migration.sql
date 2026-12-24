-- Expand phase for ARC-009 DomainVerification.
-- Existing owned-domain tokens are high-entropy DNS challenges. They are
-- migrated to a SHA-256 digest before the new authority is used for writes.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE "DomainVerificationMethod" AS ENUM ('DNS_TXT');
CREATE TYPE "DomainVerificationState" AS ENUM (
    'PENDING',
    'SUCCESS',
    'FAILED',
    'TEMPORARY_FAILURE'
);

CREATE TABLE "DomainVerification" (
    "id" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "domainId" INTEGER NOT NULL,
    "method" "DomainVerificationMethod" NOT NULL DEFAULT 'DNS_TXT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "tokenHash" TEXT NOT NULL,
    "tokenExpiresAt" TIMESTAMP(3),
    "state" "DomainVerificationState" NOT NULL DEFAULT 'PENDING',
    "verifiedAt" TIMESTAMP(3),
    "lastCheckedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DomainVerification_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DomainVerification_domainId_teamId_method_version_key"
    ON "DomainVerification"("domainId", "teamId", "method", "version");
CREATE INDEX "DomainVerification_teamId_domainId_state_idx"
    ON "DomainVerification"("teamId", "domainId", "state");

INSERT INTO "DomainVerification" (
    "id", "teamId", "domainId", "method", "version", "tokenHash", "state", "createdAt", "updatedAt"
)
SELECT
    'legacy-domain-verification-' || "id"::text,
    "teamId",
    "id",
    'DNS_TXT'::"DomainVerificationMethod",
    1,
    encode(digest("verificationToken", 'sha256'), 'hex'),
    CASE WHEN "status" = 'SUCCESS' THEN 'SUCCESS'::"DomainVerificationState"
         ELSE 'PENDING'::"DomainVerificationState" END,
    "createdAt",
    "updatedAt"
FROM "Domain"
WHERE "verificationToken" IS NOT NULL
ON CONFLICT ("domainId", "teamId", "method", "version") DO NOTHING;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "DomainVerification" dv
    LEFT JOIN "Team" t ON t."id" = dv."teamId"
    WHERE t."id" IS NULL
  ) THEN
    RAISE EXCEPTION 'DomainVerification contains orphan team ids';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM "DomainVerification" dv
    LEFT JOIN "Domain" d ON d."id" = dv."domainId" AND d."teamId" = dv."teamId"
    WHERE d."id" IS NULL
  ) THEN
    RAISE EXCEPTION 'DomainVerification contains cross-tenant or orphan domains';
  END IF;
END $$;

ALTER TABLE "DomainVerification"
    ADD CONSTRAINT "DomainVerification_teamId_fkey"
    FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DomainVerification"
    ADD CONSTRAINT "DomainVerification_domainId_teamId_fkey"
    FOREIGN KEY ("domainId", "teamId") REFERENCES "Domain"("id", "teamId") ON DELETE CASCADE ON UPDATE CASCADE;
