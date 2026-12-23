import { env } from "~/env";
import { db } from "~/server/db";
import { sendOwnedSmtpRawEmail } from "~/server/mail/owned-smtp";
import { deliverForwardingMessage } from "~/server/service/forwarding-delivery";
import { resolveAliasForwarding } from "~/server/service/alias-service";
import { verifyForwardingRouteToken } from "~/server/service/forwarding-router";
import {
  readLimitedJson,
  RequestBodyTooLargeError,
} from "~/server/http/read-limited-json";

export const dynamic = "force-dynamic";
const FORWARDING_ROUTE_HEADER = "X-DZ23-Forwarding-Route";

function bearerToken(request: Request) {
  const value = request.headers.get("authorization");
  return value?.startsWith("Bearer ")
    ? value.slice("Bearer ".length)
    : undefined;
}

function normalizeAddress(value: string) {
  return value.trim().toLowerCase();
}

/**
 * Carries the signed route proof to the next DZ23 MX hop. The header is a
 * transport carrier only: the endpoint always verifies the HMAC and context
 * before using it. It never contains a secret, and the message body is left
 * byte-for-byte unchanged.
 */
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

function isOwnedForwardingAddress(email: string) {
  const domain = env.DZ23_FORWARDING_DOMAIN?.trim().toLowerCase();
  const at = email.lastIndexOf("@");
  return Boolean(
    domain && at > 0 && email.slice(at + 1).toLowerCase() === domain,
  );
}

export async function POST(request: Request) {
  const secret = env.DZ23_INBOUND_SYNC_TOKEN;
  if (!secret) return new Response("Not found", { status: 404 });
  if (bearerToken(request) !== secret)
    return new Response("Unauthorized", { status: 401 });

  let body: unknown;
  try {
    body = await readLimitedJson(request, 26 * 1024 * 1024);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return Response.json({ error: "PAYLOAD_TOO_LARGE" }, { status: 413 });
    }
    return Response.json({ error: "INVALID_JSON" }, { status: 400 });
  }
  if (!body || typeof body !== "object")
    return Response.json({ error: "INVALID_REQUEST" }, { status: 400 });
  const input = body as Partial<{
    messageId: string;
    teamId: number;
    destinationId: string;
    recipient: string;
    raw: string;
    mailFrom: string;
    routeToken: string;
    routingHistory: string[];
  }>;
  if (
    typeof input.messageId !== "string" ||
    typeof input.teamId !== "number" ||
    typeof input.destinationId !== "string" ||
    typeof input.recipient !== "string" ||
    typeof input.raw !== "string" ||
    (input.mailFrom !== undefined && typeof input.mailFrom !== "string") ||
    (input.routeToken !== undefined && typeof input.routeToken !== "string") ||
    (input.routingHistory !== undefined &&
      (!Array.isArray(input.routingHistory) ||
        input.routingHistory.some((entry) => typeof entry !== "string")))
  ) {
    return Response.json({ error: "INVALID_REQUEST" }, { status: 400 });
  }

  try {
    const routeContextMessageId = input.routeToken
      ? verifyForwardingRouteToken(
          input.routeToken,
          env.DZ23_FORWARDING_ROUTE_SECRET ?? "",
        ).messageId
      : input.messageId;
    const route = await resolveAliasForwarding(input.teamId, input.recipient, {
      messageId: routeContextMessageId,
      secret: env.DZ23_FORWARDING_ROUTE_SECRET ?? "",
      routeToken: input.routeToken,
      routingHistory: input.routingHistory,
    });
    const destination = await db.forwardingDestination.findFirst({
      where: {
        id: input.destinationId,
        teamId: input.teamId,
        verifiedAt: { not: null },
      },
      select: { email: true },
    });
    if (
      !destination ||
      !route.recipients.includes(normalizeAddress(destination.email))
    ) {
      return Response.json(
        { error: "FORWARDING_ROUTE_DESTINATION_MISMATCH" },
        { status: 409 },
      );
    }
    const raw = isOwnedForwardingAddress(destination.email)
      ? withForwardingRouteHeader(input.raw, route.routeToken)
      : input.raw;
    const result = await deliverForwardingMessage(
      db,
      {
        messageId: input.messageId,
        teamId: input.teamId,
        destinationId: input.destinationId,
        raw,
        mailFrom: input.mailFrom,
        routeToken: route.routeToken,
        routingHistory: route.routingHistory,
        routeContextMessageId,
        routeSecret: env.DZ23_FORWARDING_ROUTE_SECRET,
      },
      sendOwnedSmtpRawEmail,
    );
    return Response.json(result, {
      status:
        result.status === "BUSY"
          ? 202
          : result.status === "EXHAUSTED" || result.status === "QUOTA_EXHAUSTED"
            ? 409
            : 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "FORWARDING_DELIVERY_FAILED";
    if (message === "FORWARDING_DESTINATION_NOT_VERIFIED") {
      return Response.json({ error: message }, { status: 409 });
    }
    if (
      message === "FORWARDING_ROUTE_CONTEXT_MISMATCH" ||
      message === "FORWARDING_LOOP_DETECTED" ||
      message === "FORWARDING_HOP_LIMIT" ||
      message === "FORWARDING_ROUTE_DESTINATION_MISMATCH" ||
      message === "INVALID_FORWARDING_ROUTE_TOKEN"
    ) {
      return Response.json({ error: message }, { status: 409 });
    }
    if (message.startsWith("INVALID_"))
      return Response.json({ error: message }, { status: 400 });
    return Response.json(
      { error: "FORWARDING_DELIVERY_FAILED" },
      { status: 502 },
    );
  }
}
