-- Expand phase for the canonical mailbox quota entity.
CREATE TABLE "MailboxQuota" (
    "id" TEXT NOT NULL,
    "mailboxId" TEXT NOT NULL,
    "quotaBytes" BIGINT NOT NULL DEFAULT 1073741824,
    "usedBytes" BIGINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MailboxQuota_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MailboxQuota_mailboxId_key" ON "MailboxQuota"("mailboxId");
CREATE INDEX "MailboxQuota_quotaBytes_usedBytes_idx" ON "MailboxQuota"("quotaBytes", "usedBytes");

INSERT INTO "MailboxQuota" ("id", "mailboxId", "quotaBytes", "usedBytes", "createdAt", "updatedAt")
SELECT
    'quota_' || md5(m."id" || ':' || clock_timestamp()::text),
    m."id",
    m."quotaBytes",
    0,
    m."createdAt",
    m."updatedAt"
FROM "Mailbox" m
WHERE NOT EXISTS (
    SELECT 1 FROM "MailboxQuota" q WHERE q."mailboxId" = m."id"
);

ALTER TABLE "MailboxQuota"
    ADD CONSTRAINT "MailboxQuota_mailboxId_fkey"
    FOREIGN KEY ("mailboxId") REFERENCES "Mailbox"("id") ON DELETE CASCADE ON UPDATE CASCADE;
