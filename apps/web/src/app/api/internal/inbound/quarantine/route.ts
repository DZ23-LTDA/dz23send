import { env } from "~/env";
import { db } from "~/server/db";
import {
  readLimitedJson,
  RequestBodyTooLargeError,
} from "~/server/http/read-limited-json";
import { createQuarantineItem } from "~/server/service/quarantine-service";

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
    if (error instanceof RequestBodyTooLargeError)
      return Response.json({ error: "PAYLOAD_TOO_LARGE" }, { status: 413 });
    return Response.json({ error: "INVALID_JSON" }, { status: 400 });
  }
  if (!body || typeof body !== "object")
    return Response.json({ error: "INVALID_REQUEST" }, { status: 400 });
  const input = body as Partial<{
    teamId: number;
    messageId: string;
    recipient: string;
    remoteAddress: string;
    mailFrom: string;
    raw: string;
    reason: string;
  }>;
  if (
    typeof input.teamId !== "number" ||
    typeof input.messageId !== "string" ||
    typeof input.recipient !== "string" ||
    typeof input.remoteAddress !== "string" ||
    typeof input.raw !== "string" ||
    typeof input.reason !== "string" ||
    (input.mailFrom !== undefined && typeof input.mailFrom !== "string")
  )
    return Response.json({ error: "INVALID_REQUEST" }, { status: 400 });

  try {
    const item = await createQuarantineItem(
      db,
      input as Parameters<typeof createQuarantineItem>[1],
    );
    return Response.json(
      { id: item.id, status: item.status },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "QUARANTINE_CREATE_FAILED";
    const status =
      message.startsWith("INVALID_") ||
      message === "QUARANTINE_MESSAGE_TOO_LARGE"
        ? 400
        : 500;
    return Response.json({ error: message }, { status });
  }
}
