import { env } from "~/env";
import {
  readInboundRouteSnapshot,
  signInboundRouteSnapshot,
} from "~/server/service/inbound-route-snapshot";

export const dynamic = "force-dynamic";

function bearerToken(request: Request) {
  const value = request.headers.get("authorization");
  return value?.startsWith("Bearer ") ? value.slice("Bearer ".length) : undefined;
}

export async function GET(request: Request) {
  const secret = env.DZ23_INBOUND_SYNC_TOKEN;
  if (!secret) return new Response("Not found", { status: 404 });

  if (bearerToken(request) !== secret) {
    return new Response("Unauthorized", { status: 401 });
  }

  const snapshot = await readInboundRouteSnapshot();
  return Response.json(signInboundRouteSnapshot(snapshot, secret), {
    headers: { "Cache-Control": "no-store" },
  });
}
