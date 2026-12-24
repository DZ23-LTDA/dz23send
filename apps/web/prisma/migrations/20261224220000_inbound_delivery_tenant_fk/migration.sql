ALTER TABLE "InboundMailboxDelivery" ADD COLUMN "teamId" INTEGER;

UPDATE "InboundMailboxDelivery" AS delivery
SET "teamId" = mailbox."teamId"
FROM "Mailbox" AS mailbox
WHERE mailbox."id" = delivery."mailboxId";

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "InboundMailboxDelivery" AS delivery
    LEFT JOIN "Mailbox" AS mailbox
      ON mailbox."id" = delivery."mailboxId"
     AND mailbox."teamId" = delivery."teamId"
    WHERE mailbox."id" IS NULL
  ) THEN
    RAISE EXCEPTION 'InboundMailboxDelivery contains an invalid mailbox/team boundary';
  END IF;
END $$;

ALTER TABLE "InboundMailboxDelivery" ALTER COLUMN "teamId" SET NOT NULL;

ALTER TABLE "InboundMailboxDelivery"
  DROP CONSTRAINT "InboundMailboxDelivery_mailboxId_fkey";

ALTER TABLE "InboundMailboxDelivery"
  ADD CONSTRAINT "InboundMailboxDelivery_mailboxId_teamId_fkey"
  FOREIGN KEY ("mailboxId", "teamId")
  REFERENCES "Mailbox"("id", "teamId")
  ON DELETE CASCADE
  ON UPDATE CASCADE;
