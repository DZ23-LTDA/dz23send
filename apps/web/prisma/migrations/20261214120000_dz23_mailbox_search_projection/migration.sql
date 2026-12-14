ALTER TABLE "MailboxMessage" ADD COLUMN "searchText" TEXT;

UPDATE "MailboxMessage"
SET "searchText" = lower(
  translate(
    concat_ws(' ', "from", "subject", coalesce("text", '')),
    'ÁÀÃÂÄáàãâäÉÈÊËéèêëÍÌÎÏíìîïÓÒÕÔÖóòõôöÚÙÛÜúùûüÇç',
    'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOooooUUUUuuuuCc'
  )
)
WHERE "searchText" IS NULL;

CREATE INDEX "MailboxMessage_mailboxId_searchText_idx"
ON "MailboxMessage"("mailboxId", "searchText");
