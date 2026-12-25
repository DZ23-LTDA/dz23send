import { env } from "~/env";
import { db } from "~/server/db";
import { readLimitedJson } from "~/server/http/read-limited-json";
import { releaseQuarantineItem } from "~/server/service/quarantine-release";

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
    body = await readLimitedJson(request, 64 * 1024);
  } catch {
    return Response.json({ error: "INVALID_JSON" }, { status: 400 });
  }
  if (!body || typeof body !== "object")
    return Response.json({ error: "INVALID_REQUEST" }, { status: 400 });
  const input = body as Partial<{ teamId: number; id: string }>;
  if (
    typeof input.teamId !== "number" ||
    !Number.isSafeInteger(input.teamId) ||
    typeof input.id !== "string" ||
    input.id.length === 0
  ) {
    return Response.json({ error: "INVALID_REQUEST" }, { status: 400 });
  }

  try {
    const result = await releaseQuarantineItem(db, input.teamId, input.id);
    return Response.json(
      {
        id: result.item.id,
        status: result.item.status,
        delivery: result.delivery,
        effects: result.effects,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "QUARANTINE_RELEASE_FAILED";
    const status =
      message === "QUARANTINE_ITEM_NOT_FOUND"
        ? 404
        : message.startsWith("INVALID_")
          ? 400
          : message === "QUARANTINE_ITEM_NOT_RELEASEABLE" ||
              message === "QUARANTINE_ITEM_BUSY" ||
              message === "QUARANTINE_ITEM_NOT_RETRYABLE" ||
              message === "FORWARDING_DESTINATION_NOT_VERIFIED"
            ? 409
            : 502;
    return Response.json({ error: message }, { status });
  }
}
