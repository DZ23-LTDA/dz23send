import type { Prisma, PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { emitOwnedSmtpSentWebhook } from "../service/owned-smtp-webhook";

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

type AmbiguousMailOutboxDb = Pick<
  PrismaClient,
  "mailOutbox" | "deliveryRecipient" | "email" | "$transaction"
>;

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
  const result = await db.mailOutbox.updateMany({
    where: {
      emailId,
      // A worker may start as soon as BullMQ accepts the job. Never let the
      // recovery caller overwrite that real PROCESSING transition after the
      // queue has begun executing the payload.
      status: { in: ["PENDING", "DISPATCHING"] },
    },
    data: { status: "ENQUEUED", lockedAt: null, lastError: null },
  });
  return result;
}

export async function markMailOutboxProcessing(
  db: MailOutboxDb,
  emailId: string,
  leaseToken?: string,
) {
  const token = leaseToken ?? randomUUID();
  const result = await db.mailOutbox.updateMany({
    where: {
      emailId,
      // A BullMQ worker can start between queue.add() and the follow-up
      // ENQUEUED marker. PENDING is valid here only for that real job path;
      // the atomic claim prevents recovery or another worker from winning it.
      status: { in: ["PENDING", "DISPATCHING", "ENQUEUED"] },
      ...(leaseToken ? { leaseToken } : {}),
    },
    data: {
      status: "PROCESSING",
      lockedAt: new Date(),
      leaseToken: token,
      submissionStartedAt: null,
      attempts: { increment: 1 },
      lastError: null,
    },
  });
  return { ...result, leaseToken: token };
}

export async function markMailOutboxCompleted(
  db: MailOutboxDb,
  emailId: string,
  leaseToken?: string,
) {
  return db.mailOutbox.updateMany({
    // A stale worker must not finalize a row that recovery has already
    // returned to dispatch or that a later attempt has not started.
    where: {
      emailId,
      status: "PROCESSING",
      ...(leaseToken ? { leaseToken } : {}),
    },
    data: {
      status: "COMPLETED",
      processedAt: new Date(),
      lockedAt: null,
      leaseToken: null,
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
  leaseToken?: string,
) {
  const result = await db.mailOutbox.updateMany({
    where: {
      emailId,
      status: "PROCESSING",
      ...(leaseToken ? { leaseToken } : {}),
      submissionStartedAt: null,
    },
    data: { submissionStartedAt: startedAt },
  });
  return result;
}

export type AmbiguousMailOutboxResolution =
  | { resolved: true; transportMessageId: string }
  | { resolved: true; failed: true; reason: "POSTFIX_BOUNCED" }
  | {
      resolved: false;
      reason:
        "NO_RECIPIENTS" | "RECIPIENT_NOT_ACCEPTED" | "OUTBOX_NOT_PROCESSING";
    };

/**
 * Resolves an SMTP-ambiguous attempt only from durable MTA evidence. A
 * deferred, incomplete, or already-released attempt is left alone. A set of
 * terminal MTA outcomes containing a bounce is finalized as FAILED instead of
 * being left in PROCESSING indefinitely.
 */
export async function resolveAmbiguousMailOutbox(
  db: AmbiguousMailOutboxDb,
  input: { emailId: string; attempt: number; now?: Date },
): Promise<AmbiguousMailOutboxResolution> {
  const recipients = await db.deliveryRecipient.findMany({
    where: { emailId: input.emailId, attempt: input.attempt },
    select: { status: true, transportMessageId: true },
  });
  if (recipients.length === 0)
    return { resolved: false, reason: "NO_RECIPIENTS" };
  if (
    recipients.some(
      (row) => row.status !== "ACCEPTED" && row.status !== "BOUNCED",
    )
  ) {
    return { resolved: false, reason: "RECIPIENT_NOT_ACCEPTED" };
  }

  const hasBounce = recipients.some((row) => row.status === "BOUNCED");

  const messageIds = [
    ...new Set(
      recipients
        .map((row) => row.transportMessageId)
        .filter((value): value is string => Boolean(value)),
    ),
  ];
  if (!hasBounce && messageIds.length !== 1) {
    return { resolved: false, reason: "RECIPIENT_NOT_ACCEPTED" };
  }
  const transportMessageId = messageIds[0];
  if (!hasBounce && !transportMessageId) {
    return { resolved: false, reason: "RECIPIENT_NOT_ACCEPTED" };
  }
  const acceptedTransportMessageId = transportMessageId as string;
  const email = await db.email.findUnique({
    where: { id: input.emailId },
    select: { teamId: true },
  });
  if (!email) return { resolved: false, reason: "OUTBOX_NOT_PROCESSING" };

  const now = input.now ?? new Date();
  const resolved = await db.$transaction(async (tx) => {
    if (hasBounce) {
      const updated = await tx.mailOutbox.updateMany({
        where: {
          emailId: input.emailId,
          status: "PROCESSING",
          submissionStartedAt: { not: null },
        },
        data: {
          status: "FAILED",
          processedAt: now,
          lockedAt: null,
          lastError: "POSTFIX_BOUNCED",
        },
      });
      if (updated.count !== 1) return false;

      await tx.email.updateMany({
        where: { id: input.emailId },
        data: { latestStatus: "FAILED" },
      });
      await tx.emailEvent.create({
        data: {
          emailId: input.emailId,
          teamId: email.teamId,
          status: "FAILED",
          data: {
            transport: "smtp",
            reason: "POSTFIX_BOUNCED",
          },
        },
      });
      return true;
    }

    const updated = await tx.mailOutbox.updateMany({
      where: {
        emailId: input.emailId,
        status: "PROCESSING",
        submissionStartedAt: { not: null },
      },
      data: { status: "COMPLETED", processedAt: now, lockedAt: null },
    });
    if (updated.count !== 1) return false;

    await tx.email.updateMany({
      where: { id: input.emailId },
      data: { latestStatus: "SENT", sesEmailId: acceptedTransportMessageId },
    });
    await tx.emailEvent.create({
      data: {
        emailId: input.emailId,
        teamId: email.teamId,
        status: "SENT",
        data: {
          transport: "smtp",
          transportMessageId: acceptedTransportMessageId,
        },
      },
    });
    return true;
  });

  if (resolved && !hasBounce) {
    const email = await db.email.findUnique({
      where: { id: input.emailId },
      select: {
        teamId: true,
        id: true,
        from: true,
        to: true,
        campaignId: true,
        contactId: true,
        domainId: true,
        subject: true,
      },
    });
    if (email) {
      await emitOwnedSmtpSentWebhook({
        teamId: email.teamId,
        emailId: email.id,
        from: email.from,
        to: email.to,
        campaignId: email.campaignId,
        contactId: email.contactId,
        domainId: email.domainId,
        subject: email.subject,
        transportMessageId: acceptedTransportMessageId,
      });
    }
  }

  return resolved
    ? hasBounce
      ? { resolved: true, failed: true, reason: "POSTFIX_BOUNCED" as const }
      : { resolved: true, transportMessageId: acceptedTransportMessageId }
    : { resolved: false, reason: "OUTBOX_NOT_PROCESSING" };
}

export async function markMailOutboxFailed(
  db: MailOutboxDb,
  emailId: string,
  error: unknown,
  leaseToken?: string,
) {
  return db.mailOutbox.updateMany({
    where: {
      emailId,
      status: { not: "COMPLETED" },
      ...(leaseToken ? { leaseToken } : {}),
    },
    data: {
      status: "FAILED",
      lockedAt: null,
      leaseToken: null,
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
    where: {
      emailId,
      // A stale queue job must never reopen a terminal intent. This predicate
      // is the database-level guard against duplicate delivery after recovery.
      status: { in: ["PENDING", "DISPATCHING", "ENQUEUED", "PROCESSING"] },
    },
    data: {
      status: "PENDING",
      lockedAt: null,
      leaseToken: null,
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
  input: {
    now?: Date;
    leaseMs?: number;
    limit?: number;
    includeFuture?: boolean;
  } = {},
) {
  const now = input.now ?? new Date();
  const leaseCutoff = new Date(now.getTime() - (input.leaseMs ?? 120_000));
  const limit = input.limit ?? 100;
  const rows =
    (await db.mailOutbox.findMany({
      where: {
        ...(input.includeFuture ? {} : { availableAt: { lte: now } }),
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
    const leaseToken = randomUUID();
    const result = await db.mailOutbox.updateMany({
      where: {
        id: row.id,
        ...(row.status === "PROCESSING"
          ? { status: "PROCESSING", lockedAt: { lt: leaseCutoff } }
          : { status: row.status }),
      },
      data: { status: "DISPATCHING", lockedAt: now, leaseToken },
    });
    if (result.count === 1) {
      claimed.push({ ...row, leaseToken });
    }
  }
  return claimed;
}
