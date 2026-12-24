ALTER TABLE "MailboxMessageAttachment" ADD COLUMN "mailboxId" TEXT;

UPDATE "MailboxMessageAttachment" AS attachment
SET "mailboxId" = message."mailboxId"
FROM "MailboxMessage" AS message
WHERE message."id" = attachment."messageId";

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "MailboxMessageAttachment" AS attachment
    LEFT JOIN "MailboxMessage" AS message
      ON message."id" = attachment."messageId"
     AND message."mailboxId" = attachment."mailboxId"
    WHERE message."id" IS NULL
  ) THEN
    RAISE EXCEPTION 'MailboxMessageAttachment contains an invalid message/mailbox boundary';
  END IF;
END $$;

ALTER TABLE "MailboxMessageAttachment" ALTER COLUMN "mailboxId" SET NOT NULL;

ALTER TABLE "MailboxMessageAttachment"
  DROP CONSTRAINT "MailboxMessageAttachment_messageId_fkey";

ALTER TABLE "MailboxMessageAttachment"
  ADD CONSTRAINT "MailboxMessageAttachment_messageId_mailboxId_fkey"
  FOREIGN KEY ("messageId", "mailboxId")
  REFERENCES "MailboxMessage"("id", "mailboxId")
  ON DELETE CASCADE
  ON UPDATE CASCADE;

CREATE INDEX "MailboxMessageAttachment_mailboxId_messageId_idx"
  ON "MailboxMessageAttachment"("mailboxId", "messageId");
