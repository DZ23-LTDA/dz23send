import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const MAX_SKEW_SECONDS = 300;

function sha256(value: Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

export async function verifyMcpRequestSignature({
  method,
  path,
  body,
  tool,
  confirmed,
  correlationId,
  idempotencyKey,
  credentialBinding,
  timestamp,
  nonce,
  signature,
  secret = process.env.DZ23_MCP_INTERNAL_SECRET,
  now = Date.now(),
}: {
  method: string;
  path: string;
  body: Uint8Array;
  tool?: string;
  confirmed: boolean;
  correlationId?: string;
  idempotencyKey?: string;
  credentialBinding?: string;
  timestamp?: string;
  nonce?: string;
  signature?: string;
  secret?: string;
  now?: number;
}): Promise<
  { valid: true; replayKey: string } | { valid: false; reason: string }
> {
  if (!secret || secret.length < 32) {
    return { valid: false, reason: "MCP internal signing is not configured" };
  }
  if (
    !tool ||
    !correlationId ||
    !timestamp ||
    !nonce ||
    !signature ||
    !credentialBinding ||
    !/^[a-f0-9]{64}$/.test(credentialBinding)
  ) {
    return { valid: false, reason: "MCP request signature is missing" };
  }
  if (!/^\d{10}$/.test(timestamp) || !/^[A-Za-z0-9_-]{16,128}$/.test(nonce)) {
    return {
      valid: false,
      reason: "MCP request signature metadata is invalid",
    };
  }
  const timestampSeconds = Number(timestamp);
  if (Math.abs(Math.floor(now / 1000) - timestampSeconds) > MAX_SKEW_SECONDS) {
    return { valid: false, reason: "MCP request signature has expired" };
  }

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
  const expected = createHmac("sha256", secret).update(canonical).digest("hex");
  const provided = signature.replace(/^sha256=/, "");
  if (!/^[a-f0-9]{64}$/.test(provided)) {
    return { valid: false, reason: "MCP request signature is invalid" };
  }
  if (
    !timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(provided, "hex"))
  ) {
    return { valid: false, reason: "MCP request signature is invalid" };
  }

  return {
    valid: true,
    replayKey: `dz23:mcp:nonce:${timestamp}:${nonce}`,
  };
}
