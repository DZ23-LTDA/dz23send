import { env } from "~/env";
import { db } from "~/server/db";
import { deliverInboundMailbox } from "~/server/mail/stalwart-inbound-delivery";
import { mapMailboxInboundError } from "~/server/inbound-api-errors";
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
    teamId: number;
    mailboxId: string;
    messageId: string;
    raw: string;
  }>;
  if (
    typeof input.teamId !== "number" ||
    typeof input.mailboxId !== "string" ||
    typeof input.messageId !== "string" ||
    typeof input.raw !== "string"
  )
    return Response.json({ error: "INVALID_REQUEST" }, { status: 400 });

  try {
    return Response.json(
      await deliverInboundMailbox(
        db,
        input as {
          teamId: number;
          mailboxId: string;
          messageId: string;
          raw: string;
        },
      ),
      {
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    const mapped = mapMailboxInboundError(error);
    return Response.json({ error: mapped.code }, { status: mapped.status });
  }
}
