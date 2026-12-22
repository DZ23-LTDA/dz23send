import { createHash, createHmac, randomUUID } from "node:crypto";

export const MCP_SIGNATURE_MAX_SKEW_SECONDS = 300;

function sha256(value: string | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

export function createMcpRequestSignature({
  secret,
  method,
  path,
  body,
  tool,
  confirmed,
  correlationId,
  idempotencyKey,
  credentialBinding,
  now = Date.now(),
  nonce = randomUUID(),
}: {
  secret: string;
  method: string;
  path: string;
  body: string;
  tool: string;
  confirmed: boolean;
  correlationId: string;
  idempotencyKey?: string;
  credentialBinding: string;
  now?: number;
  nonce?: string;
}) {
  const timestamp = Math.floor(now / 1000).toString();
  const canonical = [
    method.toUpperCase(),
    path,
    tool,
    confirmed ? "true" : "false",
    correlationId,
    idempotencyKey ?? "",
    credentialBinding,
    timestamp,
    nonce,
    sha256(body),
  ].join("\n");
  const signature = createHmac("sha256", secret)
    .update(canonical)
    .digest("hex");
  return { timestamp, nonce, signature: `sha256=${signature}` };
}
