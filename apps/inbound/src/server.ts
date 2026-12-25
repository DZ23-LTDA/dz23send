import { createServer } from "node:http";
import {
  createInboundSmtpServer,
  createLocalSpool,
  enabledRouteTargets,
  hasInboundPolicyChecks,
  InboundWorker,
  inboundMessageId,
  routeTargets,
  runInboundPolicyChecks,
  type AliasTable,
  type InboundPolicy,
  type InboundPolicyContext,
  type InboundPolicyDecision,
  type InboundMessage,
} from "./index.js";
import { verifyRouteSnapshotEnvelope } from "./route-snapshot.js";
import { parseModuleSwitch } from "./module-switch.js";

const port = Number(process.env.DZ23_INBOUND_PORT ?? 10025);
const host = process.env.DZ23_INBOUND_HOST ?? "0.0.0.0";
const spoolRoot = process.env.DZ23_INBOUND_SPOOL_ROOT ?? "/var/lib/dz23";
const routesJson = process.env.DZ23_INBOUND_ROUTES_JSON;
const controlUrl = process.env.DZ23_INBOUND_CONTROL_URL;
const syncToken = process.env.DZ23_INBOUND_SYNC_TOKEN;
const syncIntervalMs = Number(
  process.env.DZ23_INBOUND_SYNC_INTERVAL_MS ?? 30_000,
);
const deliveryUrl = process.env.DZ23_INBOUND_DELIVERY_URL;
const bounceUrl = process.env.DZ23_INBOUND_BOUNCE_URL;
const mailboxDeliveryUrl = process.env.DZ23_INBOUND_MAILBOX_DELIVERY_URL;
const reconcileUrl = process.env.DZ23_INBOUND_RECONCILE_URL;
const quarantineUrl = process.env.DZ23_INBOUND_QUARANTINE_URL;
const quarantineRescanPort = Number(
  process.env.DZ23_INBOUND_QUARANTINE_RESCAN_PORT ?? 0,
);
const moduleForwardEnabled = parseModuleSwitch(
  process.env.DZ23_MODULE_FORWARD_ENABLED,
  "DZ23_MODULE_FORWARD_ENABLED",
);
const moduleMailboxEnabled = parseModuleSwitch(
  process.env.DZ23_MODULE_MAILBOX_ENABLED,
  "DZ23_MODULE_MAILBOX_ENABLED",
);

if (controlUrl && !syncToken)
  throw new Error("DZ23_INBOUND_SYNC_TOKEN is required with control URL");
if (deliveryUrl && !syncToken)
  throw new Error("DZ23_INBOUND_SYNC_TOKEN is required with delivery URL");
if (bounceUrl && !syncToken)
  throw new Error("DZ23_INBOUND_SYNC_TOKEN is required with bounce URL");
if (mailboxDeliveryUrl && !syncToken)
  throw new Error(
    "DZ23_INBOUND_SYNC_TOKEN is required with mailbox delivery URL",
  );
if (reconcileUrl && !syncToken)
  throw new Error("DZ23_INBOUND_SYNC_TOKEN is required with reconcile URL");
if (quarantineUrl && !syncToken)
  throw new Error("DZ23_INBOUND_SYNC_TOKEN is required with quarantine URL");
if (quarantineRescanPort > 0 && !syncToken)
  throw new Error(
    "DZ23_INBOUND_SYNC_TOKEN is required with quarantine re-scan server",
  );
if (!routesJson && !controlUrl) {
  throw new Error(
    "DZ23_INBOUND_ROUTES_JSON or DZ23_INBOUND_CONTROL_URL is required",
  );
}

let table: AliasTable = { tenants: {} };
if (routesJson) {
  table = JSON.parse(routesJson) as AliasTable;
  if (
    !table ||
    typeof table !== "object" ||
    !table.tenants ||
    typeof table.tenants !== "object"
  ) {
    throw new Error("DZ23_INBOUND_ROUTES_JSON must contain tenants");
  }
}

async function refreshRoutes() {
  if (!controlUrl || !syncToken) return;
  const response = await fetch(controlUrl, {
    headers: { Authorization: `Bearer ${syncToken}` },
    signal: AbortSignal.timeout(
      Math.min(Math.max(syncIntervalMs / 2, 1_000), 15_000),
    ),
  });
  if (!response.ok)
    throw new Error(`INBOUND_ROUTE_SYNC_HTTP_${response.status}`);
  const next = verifyRouteSnapshotEnvelope(await response.json(), syncToken);
  table = next;
}

async function deliverDestination(
  destinationId: string,
  message: InboundMessage,
) {
  if (!deliveryUrl || !syncToken)
    throw new Error("INBOUND_DELIVERY_NOT_CONFIGURED");
  const response = await fetch(deliveryUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${syncToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messageId: message.id,
      teamId: message.tenantId,
      destinationId,
      recipient: message.recipient,
      raw: message.raw,
      mailFrom: message.mailFrom,
      routeToken: message.routeToken,
      routingHistory: message.routingHistory,
    }),
    signal: AbortSignal.timeout(
      Math.min(Math.max(syncIntervalMs / 2, 1_000), 15_000),
    ),
  });
  if (!response.ok) {
    if (response.status === 409) {
      const payload = (await response.json().catch(() => null)) as {
        error?: unknown;
      } | null;
      const error =
        typeof payload?.error === "string" ? payload.error : undefined;
      if (
        error === "FORWARDING_LOOP_DETECTED" ||
        error === "FORWARDING_HOP_LIMIT" ||
        error === "FORWARDING_ROUTE_CONTEXT_MISMATCH" ||
        error === "INVALID_FORWARDING_ROUTE_TOKEN" ||
        error === "FORWARDING_ROUTE_DESTINATION_MISMATCH"
      ) {
        throw new Error(`INBOUND_FORWARDING_TERMINAL:${error}`);
      }
    }
    throw new Error(`INBOUND_DELIVERY_HTTP_${response.status}`);
  }
  const result = (await response.json().catch(() => null)) as {
    status?: unknown;
  } | null;
  if (
    result?.status !== "DELIVERED" &&
    result?.status !== "ALREADY_DELIVERED"
  ) {
    throw new Error(
      `INBOUND_DELIVERY_NOT_CONFIRMED_${String(result?.status ?? "UNKNOWN")}`,
    );
  }
}

async function reconcileDeliveries() {
  if (!reconcileUrl || !syncToken) return;
  const response = await fetch(reconcileUrl, {
    method: "POST",
    headers: { Authorization: `Bearer ${syncToken}` },
    signal: AbortSignal.timeout(
      Math.min(Math.max(syncIntervalMs / 2, 1_000), 15_000),
    ),
  });
  if (!response.ok)
    throw new Error(`INBOUND_RECONCILE_HTTP_${response.status}`);
}

async function quarantineMessage(
  context: InboundPolicyContext,
  decision: InboundPolicyDecision,
) {
  if (
    !quarantineUrl ||
    !syncToken ||
    context.tenantId === undefined ||
    !context.recipient ||
    !context.raw
  ) {
    throw new Error("INBOUND_QUARANTINE_NOT_CONFIGURED");
  }
  const response = await fetch(quarantineUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${syncToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      teamId: context.tenantId,
      messageId: inboundMessageId(
        context.raw,
        context.tenantId,
        context.recipient,
      ),
      recipient: context.recipient,
      remoteAddress: context.remoteAddress,
      mailFrom: context.mailFrom,
      raw: context.raw,
      reason: decision.reason ?? "inbound policy quarantine",
    }),
    signal: AbortSignal.timeout(
      Math.min(Math.max(syncIntervalMs / 2, 1_000), 15_000),
    ),
  });
  if (!response.ok)
    throw new Error(`INBOUND_QUARANTINE_HTTP_${response.status}`);
}

async function deliverBounce(input: {
  message: { id: string; tenantId: number; raw: string; mailFrom?: string };
  messageId: string;
  destinationId: string;
  correlation: { correlationId?: string; finalRecipient: string };
}) {
  if (!bounceUrl || !syncToken)
    throw new Error("INBOUND_BOUNCE_NOT_CONFIGURED");
  const response = await fetch(bounceUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${syncToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messageId: input.messageId,
      teamId: input.message.tenantId,
      destinationId: input.destinationId,
      correlationId: input.correlation.correlationId,
      finalRecipient: input.correlation.finalRecipient,
    }),
    signal: AbortSignal.timeout(
      Math.min(Math.max(syncIntervalMs / 2, 1_000), 15_000),
    ),
  });
  if (!response.ok) throw new Error(`INBOUND_BOUNCE_HTTP_${response.status}`);
  const result = (await response.json().catch(() => null)) as {
    status?: unknown;
  } | null;
  if (result?.status !== "CORRELATED" && result?.status !== "ALREADY_BOUNCED") {
    throw new Error(
      `INBOUND_BOUNCE_NOT_CONFIRMED_${String(result?.status ?? "UNKNOWN")}`,
    );
  }
}

async function deliverMailbox(mailboxId: string, message: InboundMessage) {
  if (!mailboxDeliveryUrl || !syncToken)
    throw new Error("INBOUND_MAILBOX_DELIVERY_NOT_CONFIGURED");
  const response = await fetch(mailboxDeliveryUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${syncToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messageId: message.id,
      teamId: message.tenantId,
      mailboxId,
      raw: message.raw,
    }),
    signal: AbortSignal.timeout(
      Math.min(Math.max(syncIntervalMs / 2, 1_000), 15_000),
    ),
  });
  if (!response.ok)
    throw new Error(`INBOUND_MAILBOX_DELIVERY_HTTP_${response.status}`);
}

const spool = createLocalSpool(spoolRoot);
const inboundPolicy: InboundPolicy | undefined = quarantineUrl
  ? { quarantine: quarantineMessage }
  : undefined;
const worker =
  deliveryUrl || mailboxDeliveryUrl || bounceUrl
    ? new InboundWorker(spool, table, new Map(), {
        getTable: () => table,
        ...(deliveryUrl ? { deliverDestination } : {}),
        ...(mailboxDeliveryUrl ? { deliverMailbox } : {}),
        ...(bounceUrl ? { deliverBounce } : {}),
        moduleForwardEnabled,
        moduleMailboxEnabled,
      })
    : undefined;

if (controlUrl) {
  try {
    await refreshRoutes();
  } catch (error) {
    if (!routesJson) throw error;
    console.error(
      "DZ23 inbound route sync unavailable; retaining local snapshot",
    );
  }
}

function resolveTenant(recipient: string): number | undefined {
  const matches = Object.keys(table.tenants)
    .map(Number)
    .filter(
      (tenantId) =>
        Number.isSafeInteger(tenantId) &&
        enabledRouteTargets(routeTargets(tenantId, recipient, table), {
          moduleForwardEnabled,
          moduleMailboxEnabled,
        }).length > 0,
    );
  return matches.length === 1 ? matches[0] : undefined;
}

const server = createInboundSmtpServer({
  table,
  getTable: () => table,
  spool,
  resolveTenant,
  mailboxDeliveryConfigured:
    Boolean(mailboxDeliveryUrl) && moduleMailboxEnabled,
  moduleForwardEnabled,
  moduleMailboxEnabled,
  policy: inboundPolicy,
});

server.on("error", (error) => {
  console.error("DZ23 inbound SMTP server error", error.message);
});

server.listen(port, host, () => {
  console.log(`DZ23 inbound SMTP listening on ${host}:${port}`);
});

function readHttpBody(request: import("node:http").IncomingMessage, maxBytes: number) {
  return new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    request.on("data", (chunk: Buffer | string) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buffer.byteLength;
      if (total > maxBytes) {
        reject(new Error("PAYLOAD_TOO_LARGE"));
        request.destroy();
        return;
      }
      chunks.push(buffer);
    });
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

let rescanServer: ReturnType<typeof createServer> | undefined;
if (quarantineRescanPort > 0) {
  rescanServer = createServer(async (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    if (request.method !== "POST" || request.url !== "/internal/inbound/quarantine/rescan") {
      response.writeHead(404).end("Not found");
      return;
    }
    const authorization = request.headers.authorization;
    if (authorization !== `Bearer ${syncToken}`) {
      response.writeHead(401).end("Unauthorized");
      return;
    }
    try {
      if (!hasInboundPolicyChecks(inboundPolicy)) {
        response
          .writeHead(503, { "Content-Type": "application/json" })
          .end(JSON.stringify({ error: "INBOUND_RESCAN_POLICY_NOT_CONFIGURED" }));
        return;
      }
      const body = JSON.parse(await readHttpBody(request, 26 * 1024 * 1024)) as Partial<{
        teamId: number;
        messageId: string;
        recipient: string;
        remoteAddress: string;
        mailFrom: string;
        raw: string;
      }>;
      if (
        typeof body.teamId !== "number" ||
        typeof body.messageId !== "string" ||
        typeof body.recipient !== "string" ||
        typeof body.remoteAddress !== "string" ||
        typeof body.raw !== "string" ||
        (body.mailFrom !== undefined && typeof body.mailFrom !== "string")
      ) {
        response
          .writeHead(400, { "Content-Type": "application/json" })
          .end(JSON.stringify({ error: "INVALID_REQUEST" }));
        return;
      }
      const decision = await runInboundPolicyChecks(inboundPolicy, {
        tenantId: body.teamId,
        recipient: body.recipient,
        remoteAddress: body.remoteAddress,
        mailFrom: body.mailFrom,
        raw: body.raw,
      });
      response
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify(decision));
    } catch (error) {
      const message = error instanceof Error ? error.message : "RESCAN_FAILED";
      const status = message === "PAYLOAD_TOO_LARGE" ? 413 : 400;
      if (!response.headersSent)
        response.writeHead(status, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ error: message }));
    }
  });
  rescanServer.listen(quarantineRescanPort, host, () => {
    console.log(
      `DZ23 inbound quarantine re-scan listening on ${host}:${quarantineRescanPort}`,
    );
  });
}

if (controlUrl) {
  const timer = setInterval(
    () => {
      refreshRoutes().catch(() => {
        console.error(
          "DZ23 inbound route sync failed; retaining last valid snapshot",
        );
      });
    },
    Math.max(syncIntervalMs, 5_000),
  );
  timer.unref();
}

if (worker) {
  let running = false;
  const runWorker = async () => {
    if (running) return;
    running = true;
    try {
      await reconcileDeliveries();
    } catch {
      console.error(
        "DZ23 inbound delivery reconciliation failed; continuing with the last valid delivery state",
      );
    }
    try {
      await worker.runOnce();
    } catch (error) {
      console.error(
        "DZ23 inbound delivery worker failed; retaining spool record",
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      running = false;
    }
  };
  void runWorker();
  const timer = setInterval(
    () => void runWorker(),
    Math.max(syncIntervalMs, 1_000),
  );
  timer.unref();
}

if (reconcileUrl && !worker) {
  const timer = setInterval(
    () => {
      reconcileDeliveries().catch(() => {
        console.error("DZ23 inbound delivery reconciliation failed");
      });
    },
    Math.max(syncIntervalMs, 1_000),
  );
  timer.unref();
}

function shutdown() {
  let remaining = 1 + (rescanServer ? 1 : 0);
  const done = () => {
    remaining -= 1;
    if (remaining === 0) process.exit(0);
  };
  server.close(done);
  rescanServer?.close(done);
}

for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, shutdown);
