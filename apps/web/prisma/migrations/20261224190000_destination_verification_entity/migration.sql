-- Expand phase for ARC-009 DestinationVerification.
CREATE TYPE "DestinationVerificationState" AS ENUM (
    'PENDING', 'SUCCESS', 'FAILED', 'TEMPORARY_FAILURE'
);

CREATE TABLE "DestinationVerification" (
    "id" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "destinationId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "tokenHash" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "state" "DestinationVerificationState" NOT NULL DEFAULT 'PENDING',
    "verifiedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "DestinationVerification_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DestinationVerification_destinationId_teamId_version_key"
    ON "DestinationVerification"("destinationId", "teamId", "version");
CREATE INDEX "DestinationVerification_teamId_destinationId_state_idx"
    ON "DestinationVerification"("teamId", "destinationId", "state");

INSERT INTO "DestinationVerification" (
    "id", "teamId", "destinationId", "version", "tokenHash", "tokenExpiresAt",
    "state", "verifiedAt", "createdAt", "updatedAt"
)
SELECT
    'legacy-destination-verification-' || "id"::text,
    "teamId", "id", 1, "verificationTokenHash", "verificationTokenExpiresAt",
    CASE WHEN "verifiedAt" IS NULL THEN 'PENDING'::"DestinationVerificationState"
         ELSE 'SUCCESS'::"DestinationVerificationState" END,
    "verifiedAt", "createdAt", "updatedAt"
FROM "ForwardingDestination"
ON CONFLICT ("destinationId", "teamId", "version") DO NOTHING;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "DestinationVerification" dv
    LEFT JOIN "Team" t ON t."id" = dv."teamId" WHERE t."id" IS NULL
  ) THEN RAISE EXCEPTION 'DestinationVerification contains orphan team ids'; END IF;
  IF EXISTS (
    SELECT 1 FROM "DestinationVerification" dv
    LEFT JOIN "ForwardingDestination" d
      ON d."id" = dv."destinationId" AND d."teamId" = dv."teamId"
    WHERE d."id" IS NULL
  ) THEN RAISE EXCEPTION 'DestinationVerification contains cross-tenant destinations'; END IF;
END $$;

ALTER TABLE "DestinationVerification"
    ADD CONSTRAINT "DestinationVerification_teamId_fkey"
    FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DestinationVerification"
    ADD CONSTRAINT "DestinationVerification_destinationId_teamId_fkey"
    FOREIGN KEY ("destinationId", "teamId")
    REFERENCES "ForwardingDestination"("id", "teamId") ON DELETE CASCADE ON UPDATE CASCADE;
