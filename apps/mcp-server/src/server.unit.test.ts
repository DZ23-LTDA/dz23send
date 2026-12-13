import { afterEach, describe, expect, it } from "vitest";
import { mcpServer } from "./server.js";

async function listen() {
  await new Promise<void>((resolve) => mcpServer.listen(0, "127.0.0.1", resolve));
  const address = mcpServer.address();
  if (!address || typeof address === "string") throw new Error("MCP test server did not bind");
  return `http://127.0.0.1:${address.port}/mcp`;
}

afterEach(async () => {
  if (mcpServer.listening) await new Promise<void>((resolve, reject) => mcpServer.close((error) => error ? reject(error) : resolve()));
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
});
