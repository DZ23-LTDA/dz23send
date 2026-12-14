DROP INDEX "DeliveryRecipient_emailId_address_kind_attempt_key";

CREATE UNIQUE INDEX "DeliveryRecipient_emailId_address_attempt_key"
ON "DeliveryRecipient"("emailId", "address", "attempt");
