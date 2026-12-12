-- CreateTable
CREATE TABLE "ForwardingDestination" (
    "id" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "email" TEXT NOT NULL,
    "verificationTokenHash" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ForwardingDestination_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Alias" (
    "id" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "address" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Alias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AliasDestination" (
    "aliasId" TEXT NOT NULL,
    "destinationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AliasDestination_pkey" PRIMARY KEY ("aliasId","destinationId")
);

-- CreateTable
CREATE TABLE "OutboxEvent" (
    "id" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "OutboxEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsageEvent" (
    "id" TEXT NOT NULL,
    "teamId" INTEGER NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "units" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UsageEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ForwardingDestination_teamId_verifiedAt_idx" ON "ForwardingDestination"("teamId", "verifiedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ForwardingDestination_teamId_email_key" ON "ForwardingDestination"("teamId", "email");

-- CreateIndex
CREATE INDEX "Alias_teamId_enabled_idx" ON "Alias"("teamId", "enabled");

-- CreateIndex
CREATE UNIQUE INDEX "Alias_teamId_address_key" ON "Alias"("teamId", "address");

-- CreateIndex
CREATE INDEX "OutboxEvent_teamId_status_createdAt_idx" ON "OutboxEvent"("teamId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OutboxEvent_teamId_idempotencyKey_key" ON "OutboxEvent"("teamId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "UsageEvent_teamId_operation_createdAt_idx" ON "UsageEvent"("teamId", "operation", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "UsageEvent_teamId_idempotencyKey_key" ON "UsageEvent"("teamId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "ForwardingDestination" ADD CONSTRAINT "ForwardingDestination_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alias" ADD CONSTRAINT "Alias_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AliasDestination" ADD CONSTRAINT "AliasDestination_aliasId_fkey" FOREIGN KEY ("aliasId") REFERENCES "Alias"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AliasDestination" ADD CONSTRAINT "AliasDestination_destinationId_fkey" FOREIGN KEY ("destinationId") REFERENCES "ForwardingDestination"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboxEvent" ADD CONSTRAINT "OutboxEvent_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsageEvent" ADD CONSTRAINT "UsageEvent_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
