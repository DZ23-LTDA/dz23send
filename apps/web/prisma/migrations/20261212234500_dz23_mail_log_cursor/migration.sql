-- CreateTable
CREATE TABLE "MailLogCursor" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "offset" BIGINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MailLogCursor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MailLogCursor_source_key" ON "MailLogCursor"("source");
