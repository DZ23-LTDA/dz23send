CREATE TABLE "SmtpCredential" (
    "id" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "secretHash" TEXT NOT NULL,
    "partialSecret" TEXT NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SmtpCredential_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SmtpCredential_username_key" ON "SmtpCredential"("username");
CREATE INDEX "SmtpCredential_teamId_revokedAt_createdAt_idx" ON "SmtpCredential"("teamId", "revokedAt", "createdAt");

ALTER TABLE "SmtpCredential" ADD CONSTRAINT "SmtpCredential_teamId_fkey"
  FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
