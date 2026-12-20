import { createMcpRequestSignature } from "./mcp-signature.js";

type JsonRecord = Record<string, unknown>;
export const MCP_UPSTREAM_TIMEOUT_MS = 10_000;
export const MCP_IDEMPOTENCY_RETRY_DELAYS_MS = [100, 200, 400, 800] as const;

const SENSITIVE_RESPONSE_KEYS = new Set([
  "access_token",
  "apikey",
  "api_key",
  "authorization",
  "client_secret",
  "clientsecret",
  "cookie",
  "credential",
  "credentials",
  "password",
  "private_key",
  "privatekey",
  "refresh_token",
  "secret",
  "signing_secret",
  "signingsecret",
  "smtp_password",
  "token",
]);

function isSensitiveResponseKey(key: string) {
  return SENSITIVE_RESPONSE_KEYS.has(key.toLowerCase().replace(/-/g, "_"));
}

function sanitizeResponseValue(
  value: unknown,
  options: {
    allowToken: boolean;
    allowSecret: boolean;
    allowUploadUrl: boolean;
  },
): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeResponseValue(item, options));
  }
  if (!value || typeof value !== "object") return value;

  const result: JsonRecord = {};
  for (const [key, child] of Object.entries(value)) {
    const normalizedKey = key.toLowerCase().replace(/-/g, "_");
    const allowed =
      (normalizedKey === "token" && options.allowToken) ||
      (normalizedKey === "secret" && options.allowSecret) ||
      (normalizedKey === "upload_url" && options.allowUploadUrl);
    if (isSensitiveResponseKey(key) && !allowed) continue;
    result[key] = sanitizeResponseValue(child, options);
  }
  return result;
}

function sanitizeUpstreamResponse(value: unknown, tool?: string): unknown {
  return sanitizeResponseValue(value, {
    allowToken: tool === "create_api_key",
    allowSecret: tool === "create_webhook" || tool === "update_webhook",
    allowUploadUrl: tool === "create_mailbox_attachment_upload",
  });
}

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
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetcher(url, init);

    if (response.ok) {
      const payload = await response.json();
      return sanitizeUpstreamResponse(payload, mcpTool);
    }

    // A retry of the same idempotency key can arrive while the original
    // mutation is committing. Retry only that explicit transient condition;
    // payload conflicts and every other error remain fail-closed.
    const errorPayload = (await response.json().catch(() => null)) as {
      error?: { code?: unknown; message?: unknown };
    } | null;
    const errorCode = errorPayload?.error?.code;
    const errorMessage = errorPayload?.error?.message;
    const isTransientIdempotencyConflict =
      response.status === 409 &&
      errorCode === "NOT_UNIQUE" &&
      typeof errorMessage === "string" &&
      errorMessage.toLowerCase().includes("in progress");
    const retryDelay = isTransientIdempotencyConflict
      ? MCP_IDEMPOTENCY_RETRY_DELAYS_MS[attempt]
      : undefined;
    if (retryDelay !== undefined) {
      await new Promise((resolve) => setTimeout(resolve, retryDelay));
      continue;
    }

    // Do not forward arbitrary upstream response bodies to the MCP client;
    // retain only the public error code for actionable, non-sensitive failures.
    const code = typeof errorCode === "string" ? ` (${errorCode})` : "";
    throw new Error(
      `DZ23 API request failed with status ${response.status}${code}`,
    );
  }
}
