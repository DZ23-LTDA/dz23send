ALTER TABLE "Mailbox"
ADD COLUMN "storeAccountId" TEXT,
ADD COLUMN "storeCredentialCiphertext" TEXT,
ADD COLUMN "storeProvisionedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Mailbox_storeAccountId_key" ON "Mailbox"("storeAccountId");
