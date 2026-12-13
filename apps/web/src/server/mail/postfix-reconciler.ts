import type { PrismaClient } from "@prisma/client";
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
      const result = await db.deliveryRecipient.updateMany({
        where: {
          ...(input.attempt === undefined ? {} : { attempt: input.attempt }),
          transportMessageId: { in: messageIdCandidates(event.transportMessageId) },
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
  db: PostfixAttemptDb,
  lines: Iterable<string>,
  input: { emailId: string; attempt: number; now?: Date },
) {
  const logs = await reconcilePostfixLogs(db, lines, input);
  const resolution = await resolveAmbiguousMailOutbox(db, input);
  return { ...logs, resolution };
}
