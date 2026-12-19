-- Persist only sanitized DMARC/TLS-RPT aggregates. The source document is
-- parsed at ingestion and is never stored in this table.
CREATE TYPE "MailAuthReportType" AS ENUM ('DMARC', 'TLS_RPT');

CREATE TABLE "MailAuthReport" (
    "id" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "domainId" INTEGER NOT NULL,
    "type" "MailAuthReportType" NOT NULL,
    "reportId" TEXT NOT NULL,
    "organizationName" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "recordCount" INTEGER NOT NULL DEFAULT 0,
    "successfulSessions" INTEGER NOT NULL DEFAULT 0,
    "failedSessions" INTEGER NOT NULL DEFAULT 0,
    "summary" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MailAuthReport_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MailAuthReport_teamId_type_reportId_key"
ON "MailAuthReport"("teamId", "type", "reportId");
CREATE INDEX "MailAuthReport_teamId_domainId_periodEnd_idx"
ON "MailAuthReport"("teamId", "domainId", "periodEnd");

ALTER TABLE "MailAuthReport"
ADD CONSTRAINT "MailAuthReport_teamId_fkey"
FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "MailAuthReport"
ADD CONSTRAINT "MailAuthReport_domainId_fkey"
FOREIGN KEY ("domainId") REFERENCES "Domain"("id") ON DELETE CASCADE ON UPDATE CASCADE;
