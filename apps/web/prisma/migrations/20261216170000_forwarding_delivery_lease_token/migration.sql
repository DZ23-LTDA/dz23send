ALTER TABLE "ForwardingDelivery" ADD COLUMN "leaseToken" TEXT;

CREATE INDEX "ForwardingDelivery_leaseToken_idx"
  ON "ForwardingDelivery"("leaseToken");
