import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";

export class MailboxQuotaExceededError extends Error {
  constructor() {
    super("MAILBOX_QUOTA_EXCEEDED");
    this.name = "MailboxQuotaExceededError";
  }
}

export class MailboxQuotaUnavailableError extends Error {
  constructor() {
    super("MAILBOX_QUOTA_UNAVAILABLE");
    this.name = "MailboxQuotaUnavailableError";
  }
}

type QuotaTransaction = Pick<Prisma.TransactionClient, "$executeRaw">;

async function ensureMailboxQuotaRow(
  tx: QuotaTransaction,
  input: { teamId: number; mailboxId: string },
) {
  await tx.$executeRaw`
    INSERT INTO "MailboxQuota" ("id", "mailboxId", "teamId", "quotaBytes", "usedBytes", "createdAt", "updatedAt")
    SELECT ${`c${randomUUID().replaceAll("-", "")}`}, mailbox."id", mailbox."teamId", mailbox."quotaBytes", 0::BIGINT,
           CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
    FROM "Mailbox" AS mailbox
    WHERE mailbox."id" = ${input.mailboxId}
      AND mailbox."teamId" = ${input.teamId}
    ON CONFLICT ("mailboxId") DO NOTHING
  `;
}

/** Atomically reserves storage for a mailbox owned by the tenant. */
export async function reserveMailboxQuota(
  tx: QuotaTransaction,
  input: { teamId: number; mailboxId: string; bytes: number },
) {
  if (!Number.isSafeInteger(input.bytes) || input.bytes < 0) {
    throw new RangeError(
      "Mailbox quota bytes must be a non-negative safe integer",
    );
  }
  if (input.bytes === 0) return;

  // Expand-phase compatibility: older/directly-created mailboxes may not have
  // a quota row yet. Backfill from the legacy mirror inside the same transaction.
  await ensureMailboxQuotaRow(tx, input);

  const updated = await tx.$executeRaw`
    UPDATE "MailboxQuota" AS quota
    SET "usedBytes" = quota."usedBytes" + ${BigInt(input.bytes)},
        "updatedAt" = CURRENT_TIMESTAMP
    FROM "Mailbox" AS mailbox
    WHERE quota."mailboxId" = mailbox."id"
      AND mailbox."id" = ${input.mailboxId}
      AND mailbox."teamId" = ${input.teamId}
      AND quota."usedBytes" + ${BigInt(input.bytes)} <= quota."quotaBytes"
  `;
  if (updated === 0) throw new MailboxQuotaExceededError();
}

/** Releases storage without allowing the counter to become negative. */
export async function releaseMailboxQuota(
  tx: QuotaTransaction,
  input: { teamId: number; mailboxId: string; bytes: number },
) {
  if (!Number.isSafeInteger(input.bytes) || input.bytes < 0) {
    throw new RangeError(
      "Mailbox quota bytes must be a non-negative safe integer",
    );
  }
  if (input.bytes === 0) return;

  await ensureMailboxQuotaRow(tx, input);

  const updated = await tx.$executeRaw`
    UPDATE "MailboxQuota" AS quota
    SET "usedBytes" = GREATEST(0::BIGINT, quota."usedBytes" - ${BigInt(input.bytes)}),
        "updatedAt" = CURRENT_TIMESTAMP
    FROM "Mailbox" AS mailbox
    WHERE quota."mailboxId" = mailbox."id"
      AND mailbox."id" = ${input.mailboxId}
      AND mailbox."teamId" = ${input.teamId}
  `;
  if (updated === 0) throw new MailboxQuotaUnavailableError();
}
