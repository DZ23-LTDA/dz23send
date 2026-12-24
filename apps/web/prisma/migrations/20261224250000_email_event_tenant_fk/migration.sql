ALTER TABLE "EmailEvent" ADD COLUMN "teamId_backfill" INTEGER;

UPDATE "EmailEvent" AS event
SET "teamId_backfill" = email."teamId"
FROM "Email" AS email
WHERE email."id" = event."emailId";

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "EmailEvent" AS event
    LEFT JOIN "Email" AS email
      ON email."id" = event."emailId"
     AND email."teamId" = event."teamId_backfill"
    WHERE email."id" IS NULL
  ) THEN
    RAISE EXCEPTION 'EmailEvent contains an invalid email/team boundary';
  END IF;
END $$;

ALTER TABLE "EmailEvent" DROP COLUMN "teamId";
ALTER TABLE "EmailEvent" RENAME COLUMN "teamId_backfill" TO "teamId";
ALTER TABLE "EmailEvent" ALTER COLUMN "teamId" SET NOT NULL;

ALTER TABLE "EmailEvent"
  DROP CONSTRAINT "EmailEvent_emailId_fkey";

ALTER TABLE "EmailEvent"
  ADD CONSTRAINT "EmailEvent_emailId_teamId_fkey"
  FOREIGN KEY ("emailId", "teamId")
  REFERENCES "Email"("id", "teamId")
  ON DELETE CASCADE
  ON UPDATE CASCADE;

CREATE INDEX "EmailEvent_teamId_idx" ON "EmailEvent"("teamId");
