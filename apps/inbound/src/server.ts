import { createInboundSmtpServer, createLocalSpool, routeRecipient, type AliasTable } from "./index.js";

const port = Number(process.env.DZ23_INBOUND_PORT ?? 10025);
const host = process.env.DZ23_INBOUND_HOST ?? "0.0.0.0";
const spoolRoot = process.env.DZ23_INBOUND_SPOOL_ROOT ?? "/var/lib/dz23";
const routesJson = process.env.DZ23_INBOUND_ROUTES_JSON;

if (!routesJson) throw new Error("DZ23_INBOUND_ROUTES_JSON is required");

const table = JSON.parse(routesJson) as AliasTable;
if (!table || typeof table !== "object" || !table.tenants || typeof table.tenants !== "object") {
  throw new Error("DZ23_INBOUND_ROUTES_JSON must contain tenants");
}

function resolveTenant(recipient: string): number | undefined {
  const matches = Object.keys(table.tenants)
    .map(Number)
    .filter((tenantId) => Number.isSafeInteger(tenantId) && routeRecipient(tenantId, recipient, table).length > 0);
  return matches.length === 1 ? matches[0] : undefined;
}

const server = createInboundSmtpServer({
  table,
  spool: createLocalSpool(spoolRoot),
  resolveTenant,
});

server.on("error", (error) => {
  console.error("DZ23 inbound SMTP server error", error.message);
});

server.listen(port, host, () => {
  console.log(`DZ23 inbound SMTP listening on ${host}:${port}`);
});

function shutdown() {
  server.close(() => process.exit(0));
}

for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, shutdown);
