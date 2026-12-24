ALTER TABLE "MailboxMessage" ADD COLUMN "teamId" INTEGER;

UPDATE "MailboxMessage" AS message
SET "teamId" = mailbox."teamId"
FROM "Mailbox" AS mailbox
WHERE mailbox."id" = message."mailboxId";

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "MailboxMessage" AS message
    LEFT JOIN "Mailbox" AS mailbox
      ON mailbox."id" = message."mailboxId"
     AND mailbox."teamId" = message."teamId"
    WHERE mailbox."id" IS NULL
  ) THEN
    RAISE EXCEPTION 'MailboxMessage contains an invalid mailbox/team boundary';
  END IF;
END $$;

ALTER TABLE "MailboxMessage" ALTER COLUMN "teamId" SET NOT NULL;

ALTER TABLE "MailboxMessage"
  DROP CONSTRAINT "MailboxMessage_mailboxId_fkey";

ALTER TABLE "MailboxMessage"
  ADD CONSTRAINT "MailboxMessage_mailboxId_teamId_fkey"
  FOREIGN KEY ("mailboxId", "teamId")
  REFERENCES "Mailbox"("id", "teamId")
  ON DELETE CASCADE
  ON UPDATE CASCADE;
