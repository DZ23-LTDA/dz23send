import { describe, expect, it } from "vitest";
import { createHash, createHmac } from "node:crypto";
import { verifyMcpRequestSignature } from "./mcp-signature";

const secret = "unit-test-mcp-internal-secret-32-bytes-minimum";
const body = new TextEncoder().encode('{"subject":"hello"}');

function signatureFor(overrides: Partial<Record<string, string>> = {}) {
  const timestamp = overrides.timestamp ?? "1766059200";
  const nonce = overrides.nonce ?? "nonce-1234567890123456";
  const tool = overrides.tool ?? "send_email";
  const correlationId = overrides.correlationId ?? "corr-1234567890123456";
  const confirmed = overrides.confirmed ?? "true";
  const idempotencyKey = overrides.idempotencyKey ?? "send-key-1234567890";
  const credentialBinding = createHash("sha256")
    .update("tenant-a-mcp-key", "utf8")
    .digest("hex");
  const bodyHash = createHash("sha256").update(body).digest("hex");
  const canonical = [
    "POST",
    "/api/v1/emails",
    tool,
    confirmed,
    correlationId,
    idempotencyKey,
    credentialBinding,
    timestamp,
    nonce,
    bodyHash,
  ].join("\n");
  return {
    timestamp,
    nonce,
    tool,
    correlationId,
    idempotencyKey,
    credentialBinding,
    signature: `sha256=${createHmac("sha256", secret).update(canonical).digest("hex")}`,
  };
}

describe("MCP request signature", () => {
  it("rejects a forged or missing signature", async () => {
    const metadata = signatureFor();
    await expect(
      verifyMcpRequestSignature({
        method: "POST",
        path: "/api/v1/emails",
        body,
        tool: metadata.tool,
        confirmed: true,
        correlationId: metadata.correlationId,
        idempotencyKey: metadata.idempotencyKey,
        credentialBinding: metadata.credentialBinding,
        timestamp: metadata.timestamp,
        nonce: metadata.nonce,
        signature: "sha256=" + "0".repeat(64),
        secret,
        now: 1766059200_000,
      }),
    ).resolves.toMatchObject({ valid: false });
  });

  it("accepts a signature with a fresh timestamp and returns a replay key", async () => {
    const metadata = signatureFor();
    await expect(
      verifyMcpRequestSignature({
        method: "POST",
        path: "/api/v1/emails",
        body,
        tool: metadata.tool,
        confirmed: true,
        correlationId: metadata.correlationId,
        idempotencyKey: metadata.idempotencyKey,
        credentialBinding: metadata.credentialBinding,
        timestamp: metadata.timestamp,
        nonce: metadata.nonce,
        signature: metadata.signature,
        secret,
        now: 1766059200_000,
      }),
    ).resolves.toMatchObject({
      valid: true,
      replayKey: `dz23:mcp:nonce:${metadata.timestamp}:${metadata.nonce}`,
    });
  });

  it("binds the signature to the authenticated credential", async () => {
    const metadata = signatureFor();
    await expect(
      verifyMcpRequestSignature({
        method: "POST",
        path: "/api/v1/emails",
        body,
        tool: metadata.tool,
        confirmed: true,
        correlationId: metadata.correlationId,
        idempotencyKey: metadata.idempotencyKey,
        credentialBinding: createHash("sha256")
          .update("tenant-b-mcp-key", "utf8")
          .digest("hex"),
        timestamp: metadata.timestamp,
        nonce: metadata.nonce,
        signature: metadata.signature,
        secret,
        now: 1766059200_000,
      }),
    ).resolves.toMatchObject({ valid: false });
  });
});
