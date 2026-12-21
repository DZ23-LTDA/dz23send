import { env } from "~/env";
import { db } from "~/server/db";
import { sendOwnedSmtpRawEmail } from "~/server/mail/owned-smtp";
import { deliverForwardingMessage } from "~/server/service/forwarding-delivery";
import {
  readLimitedJson,
  RequestBodyTooLargeError,
} from "~/server/http/read-limited-json";

export const dynamic = "force-dynamic";

function bearerToken(request: Request) {
  const value = request.headers.get("authorization");
  return value?.startsWith("Bearer ")
    ? value.slice("Bearer ".length)
    : undefined;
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
    raw: string;
    mailFrom: string;
    routeToken: string;
    routingHistory: string[];
  }>;
  if (
    typeof input.messageId !== "string" ||
    typeof input.teamId !== "number" ||
    typeof input.destinationId !== "string" ||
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
    const result = await deliverForwardingMessage(
      db,
      {
        messageId: input.messageId,
        teamId: input.teamId,
        destinationId: input.destinationId,
        raw: input.raw,
        mailFrom: input.mailFrom,
        routeToken: input.routeToken,
        routingHistory: input.routingHistory,
        routeSecret: env.DZ23_FORWARDING_ROUTE_SECRET,
      },
      sendOwnedSmtpRawEmail,
    );
    return Response.json(result, {
      status:
        result.status === "BUSY"
          ? 202
          : result.status === "EXHAUSTED"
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
