import { createHash } from "node:crypto";
import { createMcpRequestSignature } from "./mcp-signature.js";

type JsonRecord = Record<string, unknown>;
export const MCP_UPSTREAM_TIMEOUT_MS = 10_000;
export const MCP_MAX_UPSTREAM_RESPONSE_BYTES = 4 * 1024 * 1024;
export const MCP_IDEMPOTENCY_RETRY_DELAYS_MS = [100, 200, 400, 800] as const;

export class Dz23ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code?: string,
  ) {
    super(
      `DZ23 API request failed with status ${status}${
        code ? ` (${code})` : ""
      }`,
    );
    this.name = "Dz23ApiRequestError";
  }
}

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

function normalizeResponseKey(key: string) {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[-\s]+/g, "_")
    .toLowerCase();
}

function isSensitiveResponseKey(key: string) {
  const normalized = normalizeResponseKey(key);
  return (
    SENSITIVE_RESPONSE_KEYS.has(normalized) ||
    normalized.endsWith("_token") ||
    normalized.endsWith("_password") ||
    normalized.endsWith("_secret") ||
    normalized.endsWith("_private_key")
  );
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
    const normalizedKey = normalizeResponseKey(key);
    const allowed =
      ((normalizedKey === "token" || normalizedKey === "partial_token") &&
        options.allowToken) ||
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

async function readJsonResponse(response: Response): Promise<unknown> {
  const declaredLength = Number(response.headers.get("content-length") ?? 0);
  if (
    Number.isFinite(declaredLength) &&
    declaredLength > MCP_MAX_UPSTREAM_RESPONSE_BYTES
  ) {
    throw new Dz23ApiRequestError(502, "UPSTREAM_RESPONSE_TOO_LARGE");
  }

  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > MCP_MAX_UPSTREAM_RESPONSE_BYTES) {
      throw new Dz23ApiRequestError(502, "UPSTREAM_RESPONSE_TOO_LARGE");
    }
    return JSON.parse(text);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MCP_MAX_UPSTREAM_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Dz23ApiRequestError(502, "UPSTREAM_RESPONSE_TOO_LARGE");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(
    Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("utf8"),
  );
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
  let mcpSigningSecret: string | undefined;
  let mcpCorrelationId: string | undefined;
  if (mcpTool) {
    mcpSigningSecret = process.env.DZ23_MCP_INTERNAL_SECRET;
    if (!mcpSigningSecret || mcpSigningSecret.length < 32) {
      throw new Error("DZ23_MCP_INTERNAL_SECRET is required for MCP writes");
    }
    mcpCorrelationId = headers["x-dz23-correlation-id"];
    if (!mcpCorrelationId) {
      throw new Error("MCP write correlation ID is required");
    }
  }

  const body =
    options.body === undefined ? undefined : JSON.stringify(options.body);
  for (let attempt = 0; ; attempt += 1) {
    const requestHeaders = { ...headers };
    if (mcpTool && mcpSigningSecret && mcpCorrelationId) {
      // A retry is a new signed transport request. Keep the idempotency key
      // stable, but rotate nonce/timestamp so anti-replay does not reject the
      // legitimate retry as a duplicate MCP request.
      const signature = createMcpRequestSignature({
        secret: mcpSigningSecret,
        method: options.method,
        path: url.pathname,
        body: body ?? "",
        tool: mcpTool,
        confirmed: requestHeaders["x-dz23-mcp-confirmed"] === "true",
        correlationId: mcpCorrelationId,
        idempotencyKey: options.idempotencyKey,
        credentialBinding: createHash("sha256")
          .update(apiKey, "utf8")
          .digest("hex"),
      });
      requestHeaders["x-dz23-mcp-timestamp"] = signature.timestamp;
      requestHeaders["x-dz23-mcp-nonce"] = signature.nonce;
      requestHeaders["x-dz23-mcp-signature"] = signature.signature;
    }
    const init: RequestInit = {
      headers: requestHeaders,
      signal: AbortSignal.timeout(MCP_UPSTREAM_TIMEOUT_MS),
    };
    if (options.method !== "GET") init.method = options.method;
    if (body !== undefined) init.body = body;
    const response = await fetcher(url, init);

    if (response.ok) {
      const payload = await readJsonResponse(response);
      return sanitizeUpstreamResponse(payload, mcpTool);
    }

    // A retry of the same idempotency key can arrive while the original
    // mutation is committing. Retry only that explicit transient condition;
    // payload conflicts and every other error remain fail-closed.
    const errorPayload = (await readJsonResponse(response).catch(() => null)) as {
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
    throw new Dz23ApiRequestError(
      response.status,
      typeof errorCode === "string" ? errorCode : undefined,
    );
  }
}
