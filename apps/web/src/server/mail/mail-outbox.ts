import type { Prisma, PrismaClient } from "@prisma/client";

export type MailOutboxPayload = {
  emailId: string;
  teamId: number;
  region: string;
  transactional: boolean;
  unsubUrl?: string;
  delay?: number;
  content?: { text?: string; html?: string };
  inReplyToMessageId?: string;
};

export type MailOutboxStatus =
  | "PENDING"
  | "DISPATCHING"
  | "ENQUEUED"
  | "PROCESSING"
  | "COMPLETED"
  | "FAILED";

type MailOutboxDb = Pick<PrismaClient, "mailOutbox" | "$transaction">;

function toJsonPayload(input: MailOutboxPayload): Prisma.InputJsonValue {
  return {
    emailId: input.emailId,
    teamId: input.teamId,
    region: input.region,
    transactional: input.transactional,
    ...(input.unsubUrl === undefined ? {} : { unsubUrl: input.unsubUrl }),
    ...(input.delay === undefined ? {} : { delay: input.delay }),
    ...(input.content === undefined ? {} : { content: input.content }),
    ...(input.inReplyToMessageId === undefined
      ? {}
      : { inReplyToMessageId: input.inReplyToMessageId }),
  };
}

/**
 * Writes the durable intent before Redis/BullMQ is touched. Repeating this
 * call is safe for the same email and resets only the dispatch state.
 */
export async function stageMailOutbox(
  db: MailOutboxDb,
  input: MailOutboxPayload,
) {
  const availableAt = new Date(Date.now() + (input.delay ?? 0));
  const data = {
    teamId: input.teamId,
    region: input.region,
    transactional: input.transactional,
    payload: toJsonPayload(input),
    status: "PENDING",
    availableAt,
    lockedAt: null,
    processedAt: null,
    submissionStartedAt: null,
    lastError: null,
  };

  return db.$transaction(async (tx) => {
    const existing = await tx.mailOutbox.findUnique({
      where: { emailId: input.emailId },
    });

    // A terminal intent is immutable. Re-enqueue callers must use a new
    // emailId instead of turning a completed delivery back into a replayable
    // job.
    if (existing?.status === "COMPLETED") return existing;

    if (existing) {
      const updated = await tx.mailOutbox.updateMany({
        where: {
          emailId: input.emailId,
          status: { not: "COMPLETED" },
        },
        data,
      });

      // If a worker completed the row after the read above, the conditional
      // update affects zero rows. Return the terminal record and never reopen
      // it for dispatch.
      if (updated.count === 0) {
        return tx.mailOutbox.findUnique({
          where: { emailId: input.emailId },
        });
      }

      return tx.mailOutbox.findUnique({
        where: { emailId: input.emailId },
      });
    }

    return tx.mailOutbox.create({
      data: {
        emailId: input.emailId,
        ...data,
      },
    });
  });
}

export async function markMailOutboxEnqueued(
  db: MailOutboxDb,
  emailId: string,
) {
  return db.mailOutbox.updateMany({
    where: {
      emailId,
      status: { in: ["PENDING", "DISPATCHING", "PROCESSING"] },
    },
    data: { status: "ENQUEUED", lockedAt: null, lastError: null },
  });
}

export async function markMailOutboxProcessing(
  db: MailOutboxDb,
  emailId: string,
) {
  return db.mailOutbox.updateMany({
    where: {
      emailId,
      status: { in: ["DISPATCHING", "ENQUEUED", "PROCESSING"] },
    },
    data: {
      status: "PROCESSING",
      lockedAt: new Date(),
      submissionStartedAt: null,
      attempts: { increment: 1 },
      lastError: null,
    },
  });
}

export async function markMailOutboxCompleted(
  db: MailOutboxDb,
  emailId: string,
) {
  return db.mailOutbox.updateMany({
    where: { emailId },
    data: {
      status: "COMPLETED",
      processedAt: new Date(),
      lockedAt: null,
    },
  });
}

/**
 * Records the point after which an SMTP retry is ambiguous. If the worker
 * dies after this update, the durable row is intentionally not auto-replayed;
 * Postfix logs must decide whether the message was accepted.
 */
export async function markMailOutboxSubmissionStarted(
  db: MailOutboxDb,
  emailId: string,
  startedAt = new Date(),
) {
  const result = await db.mailOutbox.updateMany({
    where: { emailId, status: "PROCESSING", submissionStartedAt: null },
    data: { submissionStartedAt: startedAt },
  });
  return result;
}

export async function markMailOutboxFailed(
  db: MailOutboxDb,
  emailId: string,
  error: unknown,
) {
  return db.mailOutbox.updateMany({
    where: { emailId, status: { not: "COMPLETED" } },
    data: {
      status: "FAILED",
      lockedAt: null,
      lastError: error instanceof Error ? error.message : String(error),
    },
  });
}

export async function markMailOutboxPending(
  db: MailOutboxDb,
  emailId: string,
  error?: string,
) {
  return db.mailOutbox.updateMany({
    where: { emailId },
    data: {
      status: "PENDING",
      lockedAt: null,
      submissionStartedAt: null,
      lastError: error ?? null,
    },
  });
}

/**
 * Claims rows left by a lost Redis instance or a terminated worker. The
 * conditional update makes the claim idempotent across recovery processes.
 */
export async function claimRecoverableMailOutbox(
  db: MailOutboxDb,
  input: { now?: Date; leaseMs?: number; limit?: number } = {},
) {
  const now = input.now ?? new Date();
  const leaseCutoff = new Date(now.getTime() - (input.leaseMs ?? 120_000));
  const limit = input.limit ?? 100;
  const rows = (await db.mailOutbox.findMany({
    where: {
      availableAt: { lte: now },
      OR: [
        { status: { in: ["PENDING", "ENQUEUED"] } },
        {
          status: { in: ["DISPATCHING", "PROCESSING"] },
          lockedAt: { lt: leaseCutoff },
          submissionStartedAt: null,
        },
      ],
    },
    orderBy: { createdAt: "asc" },
    take: limit,
  })) ?? [];

  const claimed = [] as typeof rows;
  for (const row of rows) {
    const result = await db.mailOutbox.updateMany({
      where: {
        id: row.id,
        ...(row.status === "PROCESSING"
          ? { status: "PROCESSING", lockedAt: { lt: leaseCutoff } }
          : { status: row.status }),
      },
      data: { status: "DISPATCHING", lockedAt: now },
    });
    if (result.count === 1) claimed.push(row);
  }
  return claimed;
}
