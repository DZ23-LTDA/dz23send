CREATE TABLE "ApiIdempotencyRecord" (
    "id" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "bodyHash" TEXT NOT NULL,
    "emailIds" JSONB NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApiIdempotencyRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ApiIdempotencyRecord_teamId_idempotencyKey_key"
ON "ApiIdempotencyRecord"("teamId", "idempotencyKey");

CREATE INDEX "ApiIdempotencyRecord_expiresAt_idx"
ON "ApiIdempotencyRecord"("expiresAt");
