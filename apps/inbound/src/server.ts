import { createInboundSmtpServer, createLocalSpool, routeRecipient, type AliasTable } from "./index.js";
import { verifyRouteSnapshotEnvelope } from "./route-snapshot.js";

const port = Number(process.env.DZ23_INBOUND_PORT ?? 10025);
const host = process.env.DZ23_INBOUND_HOST ?? "0.0.0.0";
const spoolRoot = process.env.DZ23_INBOUND_SPOOL_ROOT ?? "/var/lib/dz23";
const routesJson = process.env.DZ23_INBOUND_ROUTES_JSON;
const controlUrl = process.env.DZ23_INBOUND_CONTROL_URL;
const syncToken = process.env.DZ23_INBOUND_SYNC_TOKEN;
const syncIntervalMs = Number(process.env.DZ23_INBOUND_SYNC_INTERVAL_MS ?? 30_000);

if (controlUrl && !syncToken) throw new Error("DZ23_INBOUND_SYNC_TOKEN is required with control URL");
if (!routesJson && !controlUrl) {
  throw new Error("DZ23_INBOUND_ROUTES_JSON or DZ23_INBOUND_CONTROL_URL is required");
}

let table: AliasTable = { tenants: {} };
if (routesJson) {
  table = JSON.parse(routesJson) as AliasTable;
  if (!table || typeof table !== "object" || !table.tenants || typeof table.tenants !== "object") {
    throw new Error("DZ23_INBOUND_ROUTES_JSON must contain tenants");
  }
}

async function refreshRoutes() {
  if (!controlUrl || !syncToken) return;
  const response = await fetch(controlUrl, {
    headers: { Authorization: `Bearer ${syncToken}` },
    signal: AbortSignal.timeout(Math.min(Math.max(syncIntervalMs / 2, 1_000), 15_000)),
  });
  if (!response.ok) throw new Error(`INBOUND_ROUTE_SYNC_HTTP_${response.status}`);
  const next = verifyRouteSnapshotEnvelope(await response.json(), syncToken);
  table = next;
}

if (controlUrl) {
  try {
    await refreshRoutes();
  } catch (error) {
    if (!routesJson) throw error;
    console.error("DZ23 inbound route sync unavailable; retaining local snapshot");
  }
}

function resolveTenant(recipient: string): number | undefined {
  const matches = Object.keys(table.tenants)
    .map(Number)
    .filter((tenantId) => Number.isSafeInteger(tenantId) && routeRecipient(tenantId, recipient, table).length > 0);
  return matches.length === 1 ? matches[0] : undefined;
}

const server = createInboundSmtpServer({
  table,
  getTable: () => table,
  spool: createLocalSpool(spoolRoot),
  resolveTenant,
});

server.on("error", (error) => {
  console.error("DZ23 inbound SMTP server error", error.message);
});

server.listen(port, host, () => {
  console.log(`DZ23 inbound SMTP listening on ${host}:${port}`);
});

if (controlUrl) {
  const timer = setInterval(() => {
    refreshRoutes().catch(() => {
      console.error("DZ23 inbound route sync failed; retaining last valid snapshot");
    });
  }, Math.max(syncIntervalMs, 5_000));
  timer.unref();
}

function shutdown() {
  server.close(() => process.exit(0));
}

for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, shutdown);
