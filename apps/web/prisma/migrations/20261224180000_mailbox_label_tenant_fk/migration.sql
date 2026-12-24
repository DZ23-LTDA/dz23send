ALTER TABLE "MailboxMessageLabel" ADD COLUMN "mailboxId" TEXT;

UPDATE "MailboxMessageLabel" link
SET "mailboxId" = message."mailboxId"
FROM "MailboxMessage" message
WHERE message."id" = link."messageId";

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "MailboxMessageLabel" link
    JOIN "MailboxMessage" message ON message."id" = link."messageId"
    JOIN "MailboxLabel" label ON label."id" = link."labelId"
    WHERE link."mailboxId" IS NULL
       OR message."mailboxId" <> link."mailboxId"
       OR label."mailboxId" <> link."mailboxId"
  ) THEN
    RAISE EXCEPTION 'Cannot add mailbox label tenant boundary: inconsistent mailbox ownership exists';
  END IF;
END $$;

ALTER TABLE "MailboxMessageLabel" ALTER COLUMN "mailboxId" SET NOT NULL;

CREATE UNIQUE INDEX "MailboxMessage_id_mailboxId_key"
  ON "MailboxMessage"("id", "mailboxId");
CREATE UNIQUE INDEX "MailboxLabel_id_mailboxId_key"
  ON "MailboxLabel"("id", "mailboxId");

ALTER TABLE "MailboxMessageLabel"
  DROP CONSTRAINT IF EXISTS "MailboxMessageLabel_messageId_fkey";
ALTER TABLE "MailboxMessageLabel"
  DROP CONSTRAINT IF EXISTS "MailboxMessageLabel_labelId_fkey";

ALTER TABLE "MailboxMessageLabel"
  ADD CONSTRAINT "MailboxMessageLabel_messageId_mailboxId_fkey"
  FOREIGN KEY ("messageId", "mailboxId")
  REFERENCES "MailboxMessage"("id", "mailboxId")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MailboxMessageLabel"
  ADD CONSTRAINT "MailboxMessageLabel_labelId_mailboxId_fkey"
  FOREIGN KEY ("labelId", "mailboxId")
  REFERENCES "MailboxLabel"("id", "mailboxId")
  ON DELETE CASCADE ON UPDATE CASCADE;
