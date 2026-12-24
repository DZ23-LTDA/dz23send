ALTER TABLE "MailboxQuota" ADD COLUMN "teamId" INTEGER;

UPDATE "MailboxQuota" AS quota
SET "teamId" = mailbox."teamId"
FROM "Mailbox" AS mailbox
WHERE mailbox."id" = quota."mailboxId";

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "MailboxQuota" AS quota
    LEFT JOIN "Mailbox" AS mailbox
      ON mailbox."id" = quota."mailboxId"
     AND mailbox."teamId" = quota."teamId"
    WHERE mailbox."id" IS NULL
  ) THEN
    RAISE EXCEPTION 'MailboxQuota contains an invalid mailbox/team boundary';
  END IF;
END $$;

ALTER TABLE "MailboxQuota" ALTER COLUMN "teamId" SET NOT NULL;

ALTER TABLE "MailboxQuota"
  DROP CONSTRAINT "MailboxQuota_mailboxId_fkey";

ALTER TABLE "MailboxQuota"
  ADD CONSTRAINT "MailboxQuota_mailboxId_teamId_fkey"
  FOREIGN KEY ("mailboxId", "teamId")
  REFERENCES "Mailbox"("id", "teamId")
  ON DELETE CASCADE
  ON UPDATE CASCADE;
