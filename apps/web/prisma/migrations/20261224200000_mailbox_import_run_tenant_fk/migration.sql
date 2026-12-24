ALTER TABLE "MailboxImportRun" ADD COLUMN "teamId" INTEGER;

UPDATE "MailboxImportRun" AS run
SET "teamId" = mailbox."teamId"
FROM "Mailbox" AS mailbox
WHERE mailbox."id" = run."mailboxId";

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "MailboxImportRun" AS run
    LEFT JOIN "Mailbox" AS mailbox
      ON mailbox."id" = run."mailboxId"
     AND mailbox."teamId" = run."teamId"
    WHERE mailbox."id" IS NULL
  ) THEN
    RAISE EXCEPTION 'MailboxImportRun contains an invalid mailbox/team boundary';
  END IF;
END $$;

ALTER TABLE "MailboxImportRun" ALTER COLUMN "teamId" SET NOT NULL;

CREATE UNIQUE INDEX "Mailbox_id_teamId_key" ON "Mailbox"("id", "teamId");

ALTER TABLE "MailboxImportRun"
  DROP CONSTRAINT "MailboxImportRun_mailboxId_fkey";

ALTER TABLE "MailboxImportRun"
  ADD CONSTRAINT "MailboxImportRun_mailboxId_teamId_fkey"
  FOREIGN KEY ("mailboxId", "teamId")
  REFERENCES "Mailbox"("id", "teamId")
  ON DELETE CASCADE
  ON UPDATE CASCADE;
