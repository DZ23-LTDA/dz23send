import { createMcpRequestSignature } from "./mcp-signature.js";

type JsonRecord = Record<string, unknown>;
export const MCP_UPSTREAM_TIMEOUT_MS = 10_000;

export async function getDz23ApiJson(
  baseUrl: string,
  path: string,
  apiKey: string,
  fetcher: typeof fetch = fetch,
): Promise<unknown> {
  return requestDz23ApiJson(baseUrl, path, apiKey, { method: "GET", fetcher });
}

export async function requestDz23ApiJson(
  baseUrl: string,
  path: string,
  apiKey: string,
  options: {
    method: string;
    body?: unknown;
    idempotencyKey?: string;
    headers?: Record<string, string>;
    fetcher?: typeof fetch;
  },
): Promise<unknown> {
  const url = new URL(path, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`);
  const fetcher = options.fetcher ?? fetch;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    ...options.headers,
  };
  if (options.body !== undefined) headers["content-type"] = "application/json";
  if (options.idempotencyKey)
    headers["idempotency-key"] = options.idempotencyKey;

  const mcpTool = headers["x-dz23-mcp-tool"];
  if (mcpTool) {
    const secret = process.env.DZ23_MCP_INTERNAL_SECRET;
    if (!secret || secret.length < 32) {
      throw new Error("DZ23_MCP_INTERNAL_SECRET is required for MCP writes");
    }
    const body = options.body === undefined ? "" : JSON.stringify(options.body);
    const correlationId = headers["x-dz23-correlation-id"];
    if (!correlationId) {
      throw new Error("MCP write correlation ID is required");
    }
    const signature = createMcpRequestSignature({
      secret,
      method: options.method,
      path: url.pathname,
      body,
      tool: mcpTool,
      confirmed: headers["x-dz23-mcp-confirmed"] === "true",
      correlationId,
      idempotencyKey: options.idempotencyKey,
    });
    headers["x-dz23-mcp-timestamp"] = signature.timestamp;
    headers["x-dz23-mcp-nonce"] = signature.nonce;
    headers["x-dz23-mcp-signature"] = signature.signature;
  }

  const init: RequestInit = {
    headers,
    signal: AbortSignal.timeout(MCP_UPSTREAM_TIMEOUT_MS),
  };
  if (options.method !== "GET") init.method = options.method;
  if (options.body !== undefined) init.body = JSON.stringify(options.body);
  const response = await fetcher(url, init);

  if (!response.ok) {
    // Do not forward arbitrary upstream response bodies to the MCP client;
    // retain only the public error code for actionable, non-sensitive failures.
    const errorPayload = (await response.json().catch(() => null)) as {
      error?: { code?: unknown; message?: unknown };
    } | null;
    const code =
      typeof errorPayload?.error?.code === "string"
        ? ` (${errorPayload.error.code})`
        : "";
    const message =
      typeof errorPayload?.error?.message === "string" &&
      errorPayload.error.message.length <= 160
        ? `: ${errorPayload.error.message}`
        : "";
    throw new Error(
      `DZ23 API request failed with status ${response.status}${code}${message}`,
    );
  }

  return response.json() as Promise<JsonRecord | JsonRecord[]>;
}
