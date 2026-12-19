import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MAX_MCP_BODY_BYTES,
  MCP_DISABLED_ENV_VALUE,
  mcpServer,
} from "./server.js";

async function listen() {
  await new Promise<void>((resolve) =>
    mcpServer.listen(0, "127.0.0.1", resolve),
  );
  const address = mcpServer.address();
  if (!address || typeof address === "string")
    throw new Error("MCP test server did not bind");
  return `http://127.0.0.1:${address.port}/mcp`;
}

afterEach(async () => {
  vi.unstubAllEnvs();
  if (mcpServer.listening)
    await new Promise<void>((resolve, reject) =>
      mcpServer.close((error) => (error ? reject(error) : resolve())),
    );
});

describe("DZ23 MCP HTTP boundary", () => {
  it("rejects requests without a DZ23 bearer key before calling the API", async () => {
    const url = await listen();
    const response = await fetch(url, { method: "POST", body: "{}" });

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
  });

  it("does not expose an unrelated route", async () => {
    const url = await listen();
    const response = await fetch(url.replace("/mcp", "/health"));

    expect(response.status).toBe(404);
  });

  it("rejects an oversized MCP body before parsing it", async () => {
    const url = await listen();
    const response = await fetch(url, {
      method: "POST",
      headers: {
        authorization: "Bearer test-key",
        "content-length": String(MAX_MCP_BODY_BYTES + 1),
      },
      body: "x".repeat(MAX_MCP_BODY_BYTES + 1),
    });

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toEqual({
      error: "MCP request body is too large",
    });
  });

  it("fails closed when the MCP kill switch is disabled", async () => {
    vi.stubEnv("DZ23_MCP_ENABLED", MCP_DISABLED_ENV_VALUE);
    const url = await listen();
    const response = await fetch(url, {
      method: "POST",
      headers: { authorization: "Bearer test-key" },
      body: "{}",
    });

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      error: "DZ23 MCP is disabled",
    });
  });
});
