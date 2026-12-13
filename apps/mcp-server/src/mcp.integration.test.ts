import { createServer, type Server } from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, describe, expect, it } from "vitest";
import { createMcpHttpServer } from "./server.js";

const keys = {
  tenantA: "us_tenantA_valid",
  tenantB: "us_tenantB_valid",
  revoked: "us_tenantA_revoked",
  noReadScope: "us_tenantA_noscope",
};

const tenantData = {
  tenantA: [{ id: 101, name: "a.example.test", status: "VERIFIED" }],
  tenantB: [{ id: 202, name: "b.example.test", status: "VERIFIED" }],
};

let apiFixture: Server | undefined;
let mcpFixture: Server | undefined;

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fixture did not bind");
  return `http://127.0.0.1:${address.port}`;
}

async function close(server: Server | undefined) {
  if (server?.listening) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

async function connectClient(url: string, apiKey: string) {
  const client = new Client({ name: "dz23-mcp-integration-test", version: "0.1.0" });
  const transport = new StreamableHTTPClientTransport(new URL(`${url}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${apiKey}` } },
  });
  await client.connect(transport);
  return { client, transport };
}

afterEach(async () => {
  await close(mcpFixture);
  await close(apiFixture);
  mcpFixture = undefined;
  apiFixture = undefined;
});

describe("DZ23 MCP protocol and tenant isolation", () => {
  it("serves only the authenticated tenant and rejects revoked or unscoped keys", async () => {
    apiFixture = createServer((request, response) => {
      const authorization = request.headers.authorization;
      const key = authorization?.replace(/^Bearer\s+/i, "");
      const tenant = key === keys.tenantA ? "tenantA" : key === keys.tenantB ? "tenantB" : undefined;

      if (!tenant || key === keys.revoked || key === keys.noReadScope) {
        response.writeHead(403, { "content-type": "application/json" }).end(JSON.stringify({ error: "forbidden" }));
        return;
      }

      if (request.url === "/api/v1/domains") {
        response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(tenantData[tenant]));
        return;
      }

      response.writeHead(404).end();
    });
    const apiUrl = await listen(apiFixture);
    mcpFixture = createMcpHttpServer(apiUrl);
    const mcpUrl = await listen(mcpFixture);

    const tenantAClient = await connectClient(mcpUrl, keys.tenantA);
    const tenantBClient = await connectClient(mcpUrl, keys.tenantB);
    try {
      const [tenantA, tenantB] = await Promise.all([
        tenantAClient.client.callTool({ name: "list_domains", arguments: {} }),
        tenantBClient.client.callTool({ name: "list_domains", arguments: {} }),
      ]);

      expect(JSON.stringify(tenantA)).toContain("a.example.test");
      expect(JSON.stringify(tenantA)).not.toContain("b.example.test");
      expect(JSON.stringify(tenantB)).toContain("b.example.test");
      expect(JSON.stringify(tenantB)).not.toContain("a.example.test");
    } finally {
      await tenantAClient.transport.close();
      await tenantBClient.transport.close();
    }

    const revokedClient = await connectClient(mcpUrl, keys.revoked);
    try {
      await expect(revokedClient.client.callTool({ name: "list_domains", arguments: {} })).resolves.toMatchObject({ isError: true });
    } finally {
      await revokedClient.transport.close();
    }

    const noScopeClient = await connectClient(mcpUrl, keys.noReadScope);
    try {
      await expect(noScopeClient.client.callTool({ name: "list_domains", arguments: {} })).resolves.toMatchObject({ isError: true });
    } finally {
      await noScopeClient.transport.close();
    }
  });
});
