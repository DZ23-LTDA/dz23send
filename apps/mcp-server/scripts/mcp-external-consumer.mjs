import { performance } from "node:perf_hooks";

const baseUrl = process.env.DZ23_MCP_URL;
const apiKey = process.env.DZ23_MCP_API_KEY;
const probeWriteConfirmation =
  process.env.DZ23_MCP_PROBE_WRITE_CONFIRMATION === "true";

if (!baseUrl || !apiKey) {
  throw new Error("DZ23_MCP_URL and DZ23_MCP_API_KEY are required");
}

const endpoint = new URL("/mcp", baseUrl).toString();
let nextId = 1;

function parseResponse(text) {
  if (!text.startsWith("event:")) return text;
  const dataLine = text
    .split(/\r?\n/)
    .find((line) => line.startsWith("data: "));
  return dataLine?.slice("data: ".length) ?? "";
}

async function call(method, params) {
  const id = nextId++;
  const startedAt = performance.now();
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
  const text = await response.text();
  const parsed = parseResponse(text);
  const body = parsed ? JSON.parse(parsed) : undefined;
  if (!response.ok || body?.error) {
    throw new Error(`MCP ${method} failed with HTTP ${response.status}`);
  }
  return {
    body,
    latencyMs: Number((performance.now() - startedAt).toFixed(2)),
    payloadBytes: Buffer.byteLength(text, "utf8"),
    status: response.status,
  };
}

async function notify(method, params) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ jsonrpc: "2.0", method, params }),
  });
  if (!response.ok) {
    throw new Error(
      `MCP ${method} notification failed with HTTP ${response.status}`,
    );
  }
}

const initialize = await call("initialize", {
  capabilities: {},
  clientInfo: { name: "dz23-external-consumer", version: "1.0.0" },
  protocolVersion: "2025-06-18",
});
await notify("notifications/initialized", undefined);
const tools = await call("tools/list", {});
const capabilities = await call("tools/call", {
  arguments: {},
  name: "get_capabilities",
});
const domains = await call("tools/call", {
  arguments: {},
  name: "list_domains",
});
const mailboxes = await call("tools/call", {
  arguments: {},
  name: "list_mailboxes",
});
const writeConfirmation = probeWriteConfirmation
  ? await call("tools/call", {
      arguments: {
        name: "probe.example.test",
        region: "test",
        confirm: false,
        idempotencyKey: "external-confirmation-probe-001",
      },
      name: "create_domain",
    })
  : undefined;

const capabilityText =
  capabilities.body?.result?.content?.find((item) => item.type === "text")
    ?.text ?? "";
const capabilityState = capabilityText ? JSON.parse(capabilityText) : {};
const domainContentText =
  domains.body?.result?.content?.find((item) => item.type === "text")?.text ??
  "";
const domainResult =
  domains.body?.result?.structuredContent ??
  (domainContentText ? JSON.parse(domainContentText) : undefined);
const mailboxContentText =
  mailboxes.body?.result?.content?.find((item) => item.type === "text")?.text ??
  "";
const mailboxResult =
  mailboxes.body?.result?.structuredContent ??
  (mailboxContentText ? JSON.parse(mailboxContentText) : undefined);
const toolList = tools.body?.result?.tools ?? [];
const writeToolsExposed = toolList.filter(
  (tool) => tool?.annotations?.readOnlyHint !== true,
).length;
const advertisedToolNames = [
  ...(capabilityState.modules?.send?.read ?? []),
  ...(capabilityState.modules?.send?.write ?? []),
  ...(capabilityState.modules?.forward?.read ?? []),
  ...(capabilityState.modules?.forward?.write ?? []),
  ...(capabilityState.modules?.mailbox?.read ?? []),
  ...(capabilityState.modules?.mailbox?.write ?? []),
  "get_capabilities",
];

process.stdout.write(
  `${JSON.stringify({
    client: "native-fetch-jsonrpc",
    domainCount: Array.isArray(domainResult) ? domainResult.length : 0,
    mailboxCount: Array.isArray(mailboxResult) ? mailboxResult.length : 0,
    confirmationRequired: writeConfirmation
      ? JSON.parse(
          writeConfirmation.body?.result?.content?.find(
            (item) => item.type === "text",
          )?.text ?? "{}",
        ).confirmationRequired === true
      : null,
    latenciesMs: {
      capabilities: capabilities.latencyMs,
      domains: domains.latencyMs,
      initialize: initialize.latencyMs,
      mailboxes: mailboxes.latencyMs,
      writeConfirmation: writeConfirmation?.latencyMs ?? null,
      toolsList: tools.latencyMs,
    },
    payloadBytes: {
      capabilities: capabilities.payloadBytes,
      domains: domains.payloadBytes,
      initialize: initialize.payloadBytes,
      mailboxes: mailboxes.payloadBytes,
      writeConfirmation: writeConfirmation?.payloadBytes ?? null,
      toolsList: tools.payloadBytes,
    },
    permission: capabilityState.permission ?? null,
    protocol: capabilityState.protocol ?? null,
    scope: capabilityState.scope ?? null,
    statusCodes: [
      initialize.status,
      tools.status,
      capabilities.status,
      domains.status,
      mailboxes.status,
      ...(writeConfirmation ? [writeConfirmation.status] : []),
    ],
    advertisedToolNames,
    toolNames: toolList.map((tool) => tool?.name).filter(Boolean),
    toolCount: toolList.length,
    writeToolsExposed,
  })}\n`,
);
