-- Keep every outbox row attached to an email owned by the same tenant.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "MailOutbox" o
    JOIN "Email" e ON e."id" = o."emailId"
    WHERE e."teamId" <> o."teamId"
  ) THEN
    RAISE EXCEPTION 'Cannot add MailOutbox tenant foreign key: inconsistent email ownership exists';
  END IF;
END $$;

CREATE UNIQUE INDEX "Email_id_teamId_key" ON "Email"("id", "teamId");

ALTER TABLE "MailOutbox" DROP CONSTRAINT "MailOutbox_emailId_fkey";

ALTER TABLE "MailOutbox"
  ADD CONSTRAINT "MailOutbox_emailId_teamId_fkey"
  FOREIGN KEY ("emailId", "teamId")
  REFERENCES "Email"("id", "teamId")
  ON DELETE CASCADE ON UPDATE CASCADE;
