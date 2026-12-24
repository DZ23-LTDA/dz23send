ALTER TABLE "SearchIndexState" ADD COLUMN "teamId" INTEGER;

UPDATE "SearchIndexState" AS state
SET "teamId" = mailbox."teamId"
FROM "Mailbox" AS mailbox
WHERE mailbox."id" = state."mailboxId";

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "SearchIndexState" AS state
    LEFT JOIN "Mailbox" AS mailbox
      ON mailbox."id" = state."mailboxId"
     AND mailbox."teamId" = state."teamId"
    WHERE mailbox."id" IS NULL
  ) THEN
    RAISE EXCEPTION 'SearchIndexState contains an invalid mailbox/team boundary';
  END IF;
END $$;

ALTER TABLE "SearchIndexState" ALTER COLUMN "teamId" SET NOT NULL;

DROP INDEX "SearchIndexState_mailboxId_key";
CREATE UNIQUE INDEX "SearchIndexState_mailboxId_teamId_key"
  ON "SearchIndexState"("mailboxId", "teamId");

ALTER TABLE "SearchIndexState"
  DROP CONSTRAINT "SearchIndexState_mailboxId_fkey";

ALTER TABLE "SearchIndexState"
  ADD CONSTRAINT "SearchIndexState_mailboxId_teamId_fkey"
  FOREIGN KEY ("mailboxId", "teamId")
  REFERENCES "Mailbox"("id", "teamId")
  ON DELETE CASCADE
  ON UPDATE CASCADE;
