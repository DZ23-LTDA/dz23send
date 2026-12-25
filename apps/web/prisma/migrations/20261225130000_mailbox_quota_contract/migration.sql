-- Contract phase for the canonical MailboxQuota entity.
-- Preserve mailboxes created by older/direct paths before removing the
-- duplicated Mailbox.quotaBytes column.
INSERT INTO "MailboxQuota" ("id", "mailboxId", "teamId", "quotaBytes", "usedBytes", "createdAt", "updatedAt")
SELECT
  'quota_contract_' || md5(mailbox."id" || ':' || clock_timestamp()::text),
  mailbox."id",
  mailbox."teamId",
  mailbox."quotaBytes",
  0,
  mailbox."createdAt",
  mailbox."updatedAt"
FROM "Mailbox" AS mailbox
WHERE NOT EXISTS (
  SELECT 1 FROM "MailboxQuota" AS quota
  WHERE quota."mailboxId" = mailbox."id"
);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "Mailbox" AS mailbox
    LEFT JOIN "MailboxQuota" AS quota ON quota."mailboxId" = mailbox."id"
    WHERE quota."mailboxId" IS NULL
  ) THEN
    RAISE EXCEPTION 'MailboxQuota contract missing a mailbox row';
  END IF;
END $$;

ALTER TABLE "Mailbox" DROP COLUMN "quotaBytes";
