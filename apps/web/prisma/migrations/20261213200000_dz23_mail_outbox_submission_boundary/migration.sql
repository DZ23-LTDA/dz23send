ALTER TABLE "MailOutbox" ADD COLUMN "submissionStartedAt" TIMESTAMP(3);

CREATE INDEX "MailOutbox_status_availableAt_submissionStartedAt_idx"
ON "MailOutbox"("status", "availableAt", "submissionStartedAt");
