import type { PrismaClient } from "@prisma/client";
import { settleEmailQuota } from "../service/email-quota-reservation";
import { emitAuthenticatedDsn } from "./dsn-service";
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
type DsnReconcilerDb = DeliveryDb & {
  // Optional keeps the parser/reconciler unit boundary usable without a
  // database-backed DSN transport; the production Prisma client has both.
  email?: PrismaClient["email"];
  dsnEmission?: PrismaClient["dsnEmission"];
};
type PostfixAttemptDb = Pick<
  PrismaClient,
  "deliveryRecipient" | "mailOutbox" | "email" | "$transaction"
>;
type QuotaAwarePostfixDb = PostfixAttemptDb & {
  emailQuotaReservation?: PrismaClient["emailQuotaReservation"];
};
type PostfixCollectorDb = QuotaAwarePostfixDb & {
  email?: PrismaClient["email"];
  dsnEmission?: PrismaClient["dsnEmission"];
};

function reconcilableStatuses(status: PostfixDeliveryStatus) {
  if (status === "ACCEPTED") return ["SUBMITTING", "DEFERRED", "ACCEPTED"];
  // A local SMTP submission can optimistically mark a recipient accepted
  // before the MTA emits its final per-recipient result.  A later queue log
  // with status=bounced is authoritative and must be allowed to downgrade
  // that provisional acceptance; otherwise a rejected RCPT is permanently
  // reported as delivered.
  if (status === "BOUNCED")
    return ["SUBMITTING", "DEFERRED", "ACCEPTED", "BOUNCED"];
  return {
    OR: [
      { status: { in: ["SUBMITTING", "DEFERRED"] } },
      // SMTP acceptance happens before Postfix emits its queue-ID. Once a
      // queue-ID exists, a late deferred line must not downgrade a terminal
      // MTA acceptance observed earlier.
      { status: "ACCEPTED", queueId: null },
    ],
  };
}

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
  db: DsnReconcilerDb,
  lines: Iterable<string>,
  input: { attempt?: number },
) {
  const events = [...lines]
    .map(parsePostfixLogLine)
    .filter((event): event is PostfixLogEvent => Boolean(event));
  const messageIds = new Map<string, string>();
  let messageRows = 0;
  let deliveryRows = 0;
  let ambiguousEvents = 0;

  async function findAttemptScope(where: Record<string, unknown>) {
    const candidates = await db.deliveryRecipient.findMany({
      where,
      select: { emailId: true, attempt: true },
    });
    const scopes = [
      ...new Map(
        candidates.map(
          (row) => [`${row.emailId}:${row.attempt}`, row] as const,
        ),
      ).values(),
    ];
    if (scopes.length > 1) ambiguousEvents += 1;
    return scopes.length === 1 ? scopes[0] : null;
  }

  // Index all Message-ID events before applying recipient status. This keeps
  // the initial SMTP acceptance distinguishable from a final MTA acceptance:
  // the deferred update still sees queueId=null, while a replay after a final
  // accepted row remains terminal.
  for (const event of events) {
    if (event.kind === "MESSAGE_ID") {
      messageIds.set(
        event.queueId,
        canonicalMessageId(event.transportMessageId),
      );
    }
  }

  for (const event of events) {
    if (event.kind !== "DELIVERY") continue;
    const transportMessageId = messageIds.get(event.queueId);
    const statusFilter = reconcilableStatuses(event.status);
    const scope = await findAttemptScope({
      ...(input.attempt === undefined ? {} : { attempt: input.attempt }),
      address: event.address,
      AND: [
        Array.isArray(statusFilter)
          ? { status: { in: statusFilter } }
          : statusFilter,
        {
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
      ],
    });
    if (!scope) continue;
    const result = await db.deliveryRecipient.updateMany({
      where: {
        emailId: scope.emailId,
        attempt: scope.attempt,
        address: event.address,
        AND: [
          Array.isArray(statusFilter)
            ? { status: { in: statusFilter } }
            : statusFilter,
          {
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
        ],
      },
      data: {
        queueId: event.queueId,
        status: event.status,
        ...(event.status === "ACCEPTED"
          ? { errorCode: null }
          : { errorCode: `POSTFIX_${event.status}` }),
      },
    });
    deliveryRows += result.count;
    if (
      event.status === "BOUNCED" &&
      result.count > 0 &&
      db.email &&
      db.dsnEmission
    ) {
      await emitAuthenticatedDsn(
        db as Parameters<typeof emitAuthenticatedDsn>[0],
        {
          emailId: scope.emailId,
          address: event.address,
          attempt: scope.attempt,
        },
      );
    }
  }

  for (const event of events) {
    if (event.kind !== "MESSAGE_ID") continue;
    const canonical = canonicalMessageId(event.transportMessageId);
    const dz23MessageId = canonical.endsWith("@dz23.local")
      ? canonical.slice(0, -"@dz23.local".length)
      : undefined;
    const scope = await findAttemptScope({
      ...(input.attempt === undefined ? {} : { attempt: input.attempt }),
      OR: [
        {
          transportMessageId: {
            in: messageIdCandidates(event.transportMessageId),
          },
        },
        ...(dz23MessageId ? [{ dz23MessageId }] : []),
      ],
    });
    if (!scope) continue;
    const result = await db.deliveryRecipient.updateMany({
      where: {
        emailId: scope.emailId,
        attempt: scope.attempt,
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
  }

  return {
    messageRows,
    deliveryRows,
    ...(ambiguousEvents > 0 ? { ambiguousEvents } : {}),
  };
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
