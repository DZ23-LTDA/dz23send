import type { PrismaClient, QuarantineItem } from "@prisma/client";
import { env } from "~/env";
import { sendOwnedSmtpRawEmail } from "~/server/mail/owned-smtp";
import { deliverInboundMailbox } from "~/server/mail/stalwart-inbound-delivery";
import {
  deliverForwardingMessage,
  type ForwardingDeliveryResult,
} from "~/server/service/forwarding-delivery";
import { resolveAliasForwarding } from "~/server/service/alias-service";
import {
  claimQuarantineItem,
  transitionQuarantineItem,
} from "~/server/service/quarantine-service";

const FORWARDING_ROUTE_HEADER = "X-DZ23-Forwarding-Route";

function normalizeAddress(value: string) {
  return value.trim().toLowerCase();
}

function isOwnedForwardingAddress(email: string) {
  const domain = env.DZ23_FORWARDING_DOMAIN?.trim().toLowerCase();
  const at = email.lastIndexOf("@");
  return Boolean(
    domain && at > 0 && email.slice(at + 1).toLowerCase() === domain,
  );
}

function withForwardingRouteHeader(raw: string, routeToken: string) {
  const separator = raw.search(/\r?\n\r?\n/);
  if (separator < 0) throw new Error("INVALID_FORWARDING_MESSAGE");
  const headerBlock = raw.slice(0, separator);
  const lineBreak = headerBlock.includes("\r\n") ? "\r\n" : "\n";
  const cleanHeaders = headerBlock
    .split(/\r?\n/)
    .filter(
      (line) =>
        !line
          .toLowerCase()
          .startsWith(`${FORWARDING_ROUTE_HEADER.toLowerCase()}:`),
    )
    .join(lineBreak);
  const body = raw.slice(separator).replace(/^\r?\n\r?\n/, "");
  return `${cleanHeaders}${lineBreak}${FORWARDING_ROUTE_HEADER}: ${routeToken}${lineBreak}${lineBreak}${body}`;
}

export type QuarantineReleaseResult = {
  item: QuarantineItem;
  delivery: "MAILBOX" | "FORWARDING" | "ALREADY_RELEASED";
  effects: Array<ForwardingDeliveryResult | { status: string }>;
};

/**
 * Releases one held message through the same mailbox/forwarding boundaries
 * used by normal inbound delivery. The quarantine row is only marked
 * RELEASED after every external effect has completed or was already complete.
 * All lookups are explicitly tenant-scoped.
 */
export async function releaseQuarantineItem(
  db: PrismaClient,
  teamId: number,
  id: string,
): Promise<QuarantineReleaseResult> {
  if (!Number.isSafeInteger(teamId) || teamId < 1 || !id) {
    throw new Error("INVALID_QUARANTINE_ITEM");
  }

  const item = await db.quarantineItem.findFirst({ where: { id, teamId } });
  if (!item) throw new Error("QUARANTINE_ITEM_NOT_FOUND");
  if (item.status === "RELEASED") {
    return { item, delivery: "ALREADY_RELEASED", effects: [] };
  }
  if (item.status !== "QUARANTINED") {
    throw new Error("QUARANTINE_ITEM_NOT_RELEASEABLE");
  }
  const claimed = await claimQuarantineItem(db, teamId, id, "RELEASING");

  const recipient = normalizeAddress(claimed.recipient);
  const mailbox = await db.mailbox.findFirst({
    where: { teamId, address: recipient, enabled: true },
    select: { id: true },
  });
  if (mailbox) {
    const effect = await deliverInboundMailbox(db, {
      teamId,
      mailboxId: mailbox.id,
      messageId: claimed.messageId,
      raw: claimed.raw,
    });
    const released = await transitionQuarantineItem(
      db,
      teamId,
      claimed.id,
      "RELEASED",
      "RELEASING",
    );
    return { item: released, delivery: "MAILBOX", effects: [effect] };
  }

  const route = await resolveAliasForwarding(teamId, recipient, {
    messageId: claimed.messageId,
    secret: env.DZ23_FORWARDING_ROUTE_SECRET ?? "",
  });
  const destinations = await db.forwardingDestination.findMany({
    where: {
      teamId,
      verifiedAt: { not: null },
      email: { in: route.recipients },
    },
    select: { id: true, email: true },
  });
  const destinationByAddress = new Map(
    destinations.map((destination) => [
      normalizeAddress(destination.email),
      destination,
    ]),
  );
  if (destinationByAddress.size !== route.recipients.length) {
    throw new Error("FORWARDING_DESTINATION_NOT_VERIFIED");
  }

  const effects: ForwardingDeliveryResult[] = [];
  for (const address of route.recipients) {
    const destination = destinationByAddress.get(normalizeAddress(address));
    if (!destination) throw new Error("FORWARDING_DESTINATION_NOT_VERIFIED");
    const raw = isOwnedForwardingAddress(destination.email)
      ? withForwardingRouteHeader(claimed.raw, route.routeToken)
      : claimed.raw;
    effects.push(
      await deliverForwardingMessage(
        db,
        {
          teamId,
          messageId: claimed.messageId,
          destinationId: destination.id,
          raw,
          mailFrom: claimed.mailFrom ?? undefined,
          routeToken: route.routeToken,
          routingHistory: route.routingHistory,
          routeContextMessageId: claimed.messageId,
          routeSecret: env.DZ23_FORWARDING_ROUTE_SECRET,
        },
        sendOwnedSmtpRawEmail,
      ),
    );
  }
  const released = await transitionQuarantineItem(
    db,
    teamId,
    claimed.id,
    "RELEASED",
    "RELEASING",
  );
  return { item: released, delivery: "FORWARDING", effects };
}
