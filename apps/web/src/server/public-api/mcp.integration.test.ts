import { createServer, type Server } from "node:http";
import { ApiPermission } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "~/server/public-api";
import { addApiKey } from "~/server/service/api-service";
import { db } from "~/server/db";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
  resetRedis,
} from "~/test/integration/helpers";
import { createMcpHttpServer } from "../../../../mcp-server/src/server.js";

const describeIntegration = integrationEnabled ? describe : describe.skip;

let apiFixture: Server | undefined;
let mcpFixture: Server | undefined;

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fixture did not bind");
  return `http://127.0.0.1:${address.port}`;
}

async function close(server: Server | undefined) {
  if (server?.listening) {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

async function mcpRequest(
  url: string,
  apiKey: string,
  id: number | undefined,
  method: string,
  params: Record<string, unknown>,
) {
  const response = await fetch(`${url}/mcp`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json, text/event-stream",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ jsonrpc: "2.0", ...(id === undefined ? {} : { id }), method, params }),
  });
  expect(response.status).toBeLessThan(300);
  const text = await response.text();
  if (!text.trim()) return {};
  if (response.headers.get("content-type")?.includes("application/json")) {
    return JSON.parse(text) as { result?: unknown; error?: unknown };
  }
  const data = text
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice("data:".length).trim())
    .join("\n");
  return JSON.parse(data) as { result?: unknown; error?: unknown };
}

async function callTool(url: string, apiKey: string, id: number) {
  const initialized = await mcpRequest(url, apiKey, id, "initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "dz23-web-mcp-integration", version: "0.1.0" },
  });
  expect(initialized.error).toBeUndefined();
  await mcpRequest(url, apiKey, undefined, "notifications/initialized", {});
  return mcpRequest(url, apiKey, id + 100, "tools/call", {
    name: "list_domains",
    arguments: {},
  });
}

describeIntegration("MCP against the real DZ23 public API", () => {
  beforeEach(async () => {
    await resetDatabase();
    await resetRedis();
  });

  afterAll(async () => {
    await close(mcpFixture);
    await close(apiFixture);
    await closeIntegrationConnections();
  });

  it("keeps two persisted API-key tenants isolated and rejects a revoked key", async () => {
    const teamA = await createTeam({ name: "MCP API tenant A", apiRateLimit: 100 });
    const teamB = await createTeam({ name: "MCP API tenant B", apiRateLimit: 100 });
    const domainA = await db.domain.create({
      data: { teamId: teamA.id, name: "mcp-a.example.test", publicKey: "fixture-a" },
    });
    await db.domain.create({
      data: { teamId: teamB.id, name: "mcp-b.example.test", publicKey: "fixture-b" },
    });
    const keyA = await addApiKey({
      name: "mcp-a",
      permission: ApiPermission.FULL,
      teamId: teamA.id,
    });
    const keyB = await addApiKey({
      name: "mcp-b",
      permission: ApiPermission.FULL,
      teamId: teamB.id,
    });
    const revokedKey = await addApiKey({
      name: "mcp-revoked",
      permission: ApiPermission.FULL,
      teamId: teamA.id,
    });
    const mcpReadKey = await addApiKey({
      name: "mcp-read-only",
      permission: ApiPermission.MCP_READ,
      teamId: teamA.id,
    });

    apiFixture = createServer(async (request, response) => {
      const requestUrl = new URL(request.url ?? "/", "http://127.0.0.1");
      const body = request.method === "GET" || request.method === "HEAD"
        ? undefined
        : await new Promise<Buffer>((resolve, reject) => {
            const chunks: Buffer[] = [];
            request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
            request.on("end", () => resolve(Buffer.concat(chunks)));
            request.on("error", reject);
          });
      const upstream = await app.fetch(
        new Request(`http://127.0.0.1${requestUrl.pathname}${requestUrl.search}`, {
          method: request.method,
          headers: new Headers(request.headers as Record<string, string>),
          body: body?.length ? new Uint8Array(body) : undefined,
        }),
      );
      response.writeHead(upstream.status, Object.fromEntries(upstream.headers));
      response.end(Buffer.from(await upstream.arrayBuffer()));
    });
    const apiUrl = await listen(apiFixture);
    mcpFixture = createMcpHttpServer(apiUrl);
    const mcpUrl = await listen(mcpFixture);

    const [resultA, resultB] = await Promise.all([
      callTool(mcpUrl, keyA, 1),
      callTool(mcpUrl, keyB, 2),
    ]);
    expect(JSON.stringify(resultA)).toContain("mcp-a.example.test");
    expect(JSON.stringify(resultA)).not.toContain("mcp-b.example.test");
    expect(JSON.stringify(resultB)).toContain("mcp-b.example.test");
    expect(JSON.stringify(resultB)).not.toContain("mcp-a.example.test");

    const readOnlyResult = await callTool(mcpUrl, mcpReadKey, 4);
    expect(JSON.stringify(readOnlyResult)).toContain("mcp-a.example.test");

    const mutationAttempt = await fetch(`${apiUrl}/api/v1/emails`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${mcpReadKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    expect(mutationAttempt.status).toBe(403);
    await expect(mutationAttempt.json()).resolves.toMatchObject({
      error: { message: "MCP_READ API keys are read-only" },
    });

    await db.apiKey.delete({ where: { clientId: revokedKey.split("_")[1] } });
    const revokedResult = await callTool(mcpUrl, revokedKey, 3);
    expect(JSON.stringify(revokedResult)).toContain("DZ23 API request failed with status 403");

    expect(domainA.teamId).toBe(teamA.id);
  });
});
