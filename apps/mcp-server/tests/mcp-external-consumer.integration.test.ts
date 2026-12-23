import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { createMcpHttpServer } from "../src/server.js";

const apiKey = "us_external_consumer_tenant_a";
const externalConsumerPath = fileURLToPath(
  new URL("../scripts/mcp-external-consumer.mjs", import.meta.url),
);

let apiFixture: Server | undefined;
let mcpFixture: Server | undefined;

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("fixture did not bind");
  return `http://127.0.0.1:${address.port}`;
}

async function close(server: Server | undefined) {
  if (server?.listening) {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

async function runExternalConsumer(
  url: string,
  options: { apiKey?: string; probeWriteConfirmation?: boolean } = {},
) {
  return await new Promise<Record<string, unknown>>((resolve, reject) => {
    const child = spawn(process.execPath, [externalConsumerPath], {
      env: {
        ...process.env,
        DZ23_MCP_API_KEY: options.apiKey ?? apiKey,
        DZ23_MCP_URL: url,
        ...(options.probeWriteConfirmation
          ? { DZ23_MCP_PROBE_WRITE_CONFIRMATION: "true" }
          : {}),
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    child.once("error", reject);
    child.once("exit", (code) => {
      if (code !== 0) {
        reject(
          new Error(
            `external consumer exited ${code}: ${Buffer.concat(stderr).toString("utf8")}`,
          ),
        );
        return;
      }
      try {
        resolve(
          JSON.parse(Buffer.concat(stdout).toString("utf8")) as Record<
            string,
            unknown
          >,
        );
      } catch (error) {
        reject(error);
      }
    });
  });
}

afterEach(async () => {
  await close(mcpFixture);
  await close(apiFixture);
  mcpFixture = undefined;
  apiFixture = undefined;
});

describe("independent external MCP consumer", () => {
  it("uses native fetch/JSON-RPC and reports sanitized metrics", async () => {
    apiFixture = createServer((request, response) => {
      const key = request.headers.authorization?.replace(/^Bearer\s+/i, "");
      if (key !== apiKey) {
        response.writeHead(403).end(JSON.stringify({ error: "forbidden" }));
        return;
      }
      const pathname = new URL(request.url ?? "/", "http://fixture").pathname;
      if (pathname === "/api/v1/mcp/capabilities") {
        response.writeHead(200, { "content-type": "application/json" }).end(
          JSON.stringify({
            protocol: "dz23-mcp",
            version: "0.1.0",
            scope: "authenticated-tenant",
            permission: "MCP_READ",
            modules: { send: true, forward: true, mailbox: true },
          }),
        );
        return;
      }
      if (pathname === "/api/v1/domains") {
        response
          .writeHead(200, { "content-type": "application/json" })
          .end(
            JSON.stringify([
              { id: 101, name: "a.example.test", status: "VERIFIED" },
            ]),
          );
        return;
      }
      if (pathname === "/api/v1/mailboxes") {
        response
          .writeHead(200, { "content-type": "application/json" })
          .end(
            JSON.stringify([
              {
                id: "mailbox-a",
                address: "inbox@a.example.test",
                enabled: true,
              },
            ]),
          );
        return;
      }
      response.writeHead(404).end(JSON.stringify({ error: "not found" }));
    });
    const apiUrl = await listen(apiFixture);
    mcpFixture = createMcpHttpServer(apiUrl);
    const result = await runExternalConsumer(await listen(mcpFixture));

    expect(result).toMatchObject({
      client: "native-fetch-jsonrpc",
      domainCount: 1,
      mailboxCount: 1,
      permission: "MCP_READ",
      protocol: "dz23-mcp",
      scope: "authenticated-tenant",
      statusCodes: [200, 200, 200, 200, 200],
      writeToolsExposed: 0,
    });
    expect(result.toolCount).toBeGreaterThan(0);
    expect(result.toolNames).toEqual(
      expect.arrayContaining(result.advertisedToolNames as string[]),
    );
    expect(result.latenciesMs).toEqual(
      expect.objectContaining({
        capabilities: expect.any(Number),
        domains: expect.any(Number),
        initialize: expect.any(Number),
        mailboxes: expect.any(Number),
        toolsList: expect.any(Number),
      }),
    );
    expect(result.payloadBytes).toEqual(
      expect.objectContaining({
        capabilities: expect.any(Number),
        domains: expect.any(Number),
        initialize: expect.any(Number),
        mailboxes: expect.any(Number),
        toolsList: expect.any(Number),
      }),
    );
  });

  it("requires explicit confirmation before an external MCP write", async () => {
    const writeKey = "us_external_consumer_write_tenant_a";
    apiFixture = createServer((request, response) => {
      const key = request.headers.authorization?.replace(/^Bearer\s+/i, "");
      if (key !== writeKey) {
        response.writeHead(403).end(JSON.stringify({ error: "forbidden" }));
        return;
      }
      const pathname = new URL(request.url ?? "/", "http://fixture").pathname;
      if (pathname === "/api/v1/mcp/capabilities") {
        response.writeHead(200, { "content-type": "application/json" }).end(
          JSON.stringify({
            protocol: "dz23-mcp",
            version: "0.1.0",
            scope: "authenticated-tenant",
            permission: "MCP_WRITE",
            modules: { send: true, forward: true, mailbox: true },
          }),
        );
        return;
      }
      if (pathname === "/api/v1/domains" && request.method === "GET") {
        response
          .writeHead(200, { "content-type": "application/json" })
          .end("[]");
        return;
      }
      if (pathname === "/api/v1/mailboxes") {
        response
          .writeHead(200, { "content-type": "application/json" })
          .end("[]");
        return;
      }
      if (pathname === "/api/v1/domains" && request.method === "POST") {
        response
          .writeHead(500)
          .end(JSON.stringify({ error: "mutation must not reach upstream" }));
        return;
      }
      response.writeHead(404).end(JSON.stringify({ error: "not found" }));
    });
    const apiUrl = await listen(apiFixture);
    mcpFixture = createMcpHttpServer(apiUrl);
    const result = await runExternalConsumer(await listen(mcpFixture), {
      apiKey: writeKey,
      probeWriteConfirmation: true,
    });

    expect(result).toMatchObject({
      confirmationRequired: true,
      permission: "MCP_WRITE",
      scope: "authenticated-tenant",
      statusCodes: [200, 200, 200, 200, 200, 200],
    });
    expect(result.writeToolsExposed).toBeGreaterThan(0);
    expect(result.toolNames).toEqual(
      expect.arrayContaining(result.advertisedToolNames as string[]),
    );
  });
});
