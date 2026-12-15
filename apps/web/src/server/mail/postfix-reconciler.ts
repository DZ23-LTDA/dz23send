import type { PrismaClient } from "@prisma/client";
import { settleEmailQuota } from "../service/email-quota-reservation";
import { resolveAmbiguousMailOutbox } from "./mail-outbox";

export type PostfixDeliveryStatus = "ACCEPTED" | "DEFERRED" | "BOUNCED";

export type PostfixLogEvent =
  | {
      kind: "MESSAGE_ID";
      queueId: string;
      transportMessageId: string;
    }
  | {
      kind: "DELIVERY";
      queueId: string;
      address: string;
      status: PostfixDeliveryStatus;
    };

type DeliveryDb = Pick<PrismaClient, "deliveryRecipient">;
type PostfixAttemptDb = Pick<
  PrismaClient,
  "deliveryRecipient" | "mailOutbox" | "email" | "$transaction"
>;
type QuotaAwarePostfixDb = PostfixAttemptDb & {
  emailQuotaReservation?: PrismaClient["emailQuotaReservation"];
};
type PostfixCollectorDb = QuotaAwarePostfixDb;

async function settleReconciledQuota(db: QuotaAwarePostfixDb, emailId: string) {
  if (!db.emailQuotaReservation) return;
  await settleEmailQuota(emailId, db as Parameters<typeof settleEmailQuota>[1]);
}

async function settleAlreadyCompletedDelivery(
  db: QuotaAwarePostfixDb,
  input: { emailId: string; attempt: number },
) {
  if (!db.emailQuotaReservation) return;
  const [email, recipients] = await Promise.all([
    db.email.findUnique({
      where: { id: input.emailId },
      select: { latestStatus: true },
    }),
    db.deliveryRecipient.findMany({
      where: { emailId: input.emailId, attempt: input.attempt },
      select: { status: true },
    }),
  ]);
  if (
    email?.latestStatus === "SENT" &&
    recipients.length > 0 &&
    recipients.every((row) => row.status === "ACCEPTED")
  ) {
    await settleReconciledQuota(db, input.emailId);
  }
}

function canonicalMessageId(value: string) {
  return value.trim().replace(/^</, "").replace(/>$/, "");
}

function messageIdCandidates(value: string) {
  const canonical = canonicalMessageId(value);
  return [...new Set([value, canonical, `<${canonical}>`])];
}

/** Parses only queue-id, Message-ID and final recipient status fields. */
export function parsePostfixLogLine(line: string): PostfixLogEvent | null {
  const prefix = line.match(
    // eslint-disable-next-line no-useless-escape -- the escaped bracket is part of the log grammar.
    /postfix\/[^\s\[]+(?:\[[0-9]+\])?:\s+([A-Za-z0-9]+):\s+(.+)$/,
  );
  if (!prefix) return null;

  const queueId = prefix[1];
  const body = prefix[2];
  if (!queueId || !body) return null;
  const messageId = body.match(/message-id=<([^>]+)>/i)?.[1];
  if (messageId) {
    return {
      kind: "MESSAGE_ID",
      queueId,
      transportMessageId: `<${messageId}>`,
    };
  }

  const delivery = body.match(
    /to=<([^>]+)>.*\bstatus=(sent|deferred|bounced)\b/i,
  );
  if (!delivery) return null;

  const address = delivery[1];
  const rawStatus = delivery[2];
  if (!address || !rawStatus) return null;
  const status = rawStatus.toLowerCase();
  return {
    kind: "DELIVERY",
    queueId,
    address: address.trim().toLowerCase(),
    status:
      status === "sent"
        ? "ACCEPTED"
        : status === "deferred"
          ? "DEFERRED"
          : "BOUNCED",
  };
}

/**
 * Reconciles durable recipient rows from persisted Postfix logs. The caller
 * supplies a bounded log slice and the attempt being inspected; no queue-ID
 * is invented when Postfix has not emitted an observable event.
 */
export async function reconcilePostfixLogs(
  db: DeliveryDb,
  lines: Iterable<string>,
  input: { attempt?: number },
) {
  const messageIds = new Map<string, string>();
  let messageRows = 0;
  let deliveryRows = 0;

  for (const line of lines) {
    const event = parsePostfixLogLine(line);
    if (!event) continue;

    if (event.kind === "MESSAGE_ID") {
      const canonical = canonicalMessageId(event.transportMessageId);
      messageIds.set(event.queueId, canonical);
      const dz23MessageId = canonical.endsWith("@dz23.local")
        ? canonical.slice(0, -"@dz23.local".length)
        : undefined;
      const result = await db.deliveryRecipient.updateMany({
        where: {
          ...(input.attempt === undefined ? {} : { attempt: input.attempt }),
          OR: [
            {
              transportMessageId: {
                in: messageIdCandidates(event.transportMessageId),
              },
            },
            ...(dz23MessageId ? [{ dz23MessageId }] : []),
          ],
        },
        data: {
          queueId: event.queueId,
          transportMessageId: event.transportMessageId,
        },
      });
      messageRows += result.count;
      continue;
    }

    const transportMessageId = messageIds.get(event.queueId);
    const result = await db.deliveryRecipient.updateMany({
      where: {
        ...(input.attempt === undefined ? {} : { attempt: input.attempt }),
        address: event.address,
        OR: [
          { queueId: event.queueId },
          ...(transportMessageId
            ? [
                {
                  transportMessageId: {
                    in: messageIdCandidates(transportMessageId),
                  },
                },
              ]
            : []),
        ],
      },
      data: {
        queueId: event.queueId,
        status: event.status,
        ...(event.status === "ACCEPTED"
          ? {}
          : { errorCode: `POSTFIX_${event.status}` }),
      },
    });
    deliveryRows += result.count;
  }

  return { messageRows, deliveryRows };
}

/**
 * Reconciles one known ambiguous attempt and applies the conservative
 * terminal transition only when every recipient is observed as sent.
 */
export async function reconcilePostfixAttempt(
  db: QuotaAwarePostfixDb,
  lines: Iterable<string>,
  input: { emailId: string; attempt: number; now?: Date },
) {
  const logs = await reconcilePostfixLogs(db, lines, input);
  const resolution = await resolveAmbiguousMailOutbox(db, input);
  if (resolution.resolved) await settleReconciledQuota(db, input.emailId);
  else if (resolution.reason === "OUTBOX_NOT_PROCESSING")
    await settleAlreadyCompletedDelivery(db, input);
  return { ...logs, resolution };
}

/**
 * Collector entry point: discovers affected email attempts from queue IDs
 * after the log slice has been applied, then resolves each one idempotently.
 */
export async function reconcilePostfixChunk(
  db: PostfixCollectorDb,
  lines: Iterable<string>,
  input: { attempt?: number; now?: Date },
) {
  const materializedLines = [...lines];
  const logs = await reconcilePostfixLogs(db, materializedLines, input);
  const queueIds = [
    ...new Set(
      materializedLines
        .map(parsePostfixLogLine)
        .filter((event): event is PostfixLogEvent => Boolean(event))
        .map((event) => event.queueId),
    ),
  ];
  if (queueIds.length === 0) {
    return { ...logs, resolved: 0, ambiguous: 0 };
  }

  const attempts = await db.deliveryRecipient.findMany({
    where: {
      queueId: { in: queueIds },
      ...(input.attempt === undefined ? {} : { attempt: input.attempt }),
    },
    select: { emailId: true, attempt: true },
  });
  const uniqueAttempts = [
    ...new Map(
      attempts.map((row) => [`${row.emailId}:${row.attempt}`, row] as const),
    ).values(),
  ];
  const resolutions = await Promise.all(
    uniqueAttempts.map(async (row) => {
      const resolution = await resolveAmbiguousMailOutbox(db, {
        emailId: row.emailId,
        attempt: row.attempt,
        now: input.now,
      });
      if (resolution.resolved) await settleReconciledQuota(db, row.emailId);
      else if (resolution.reason === "OUTBOX_NOT_PROCESSING") {
        await settleAlreadyCompletedDelivery(db, row);
      }
      return resolution;
    }),
  );
  return {
    ...logs,
    resolved: resolutions.filter((result) => result.resolved).length,
    ambiguous: resolutions.filter(
      (result) => !result.resolved && result.reason !== "OUTBOX_NOT_PROCESSING",
    ).length,
  };
}
