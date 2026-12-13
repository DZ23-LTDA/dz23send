import { env } from "~/env";
import { db } from "~/server/db";
import { reconcileForwardingDeliveries } from "~/server/service/forwarding-delivery";

export const dynamic = "force-dynamic";

function bearerToken(request: Request) {
  const value = request.headers.get("authorization");
  return value?.startsWith("Bearer ") ? value.slice("Bearer ".length) : undefined;
}

export async function POST(request: Request) {
  const secret = env.DZ23_INBOUND_SYNC_TOKEN;
  if (!secret) return new Response("Not found", { status: 404 });
  if (bearerToken(request) !== secret) return new Response("Unauthorized", { status: 401 });

  const result = await reconcileForwardingDeliveries(db);
  return Response.json(result, {
    headers: { "Cache-Control": "no-store" },
  });
}
