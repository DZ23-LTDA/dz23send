import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { createMcpHttpServer } from "./server.js";

const keys = {
  tenantA: "us_tenantA_valid",
  tenantB: "us_tenantB_valid",
  revoked: "us_tenantA_revoked",
  noReadScope: "us_tenantA_noscope",
  writeA: "us_tenantA_write",
};

const tenantData = {
  tenantA: {
    domains: [{ id: 101, name: "a.example.test", status: "VERIFIED" }],
    domain: { id: 101, name: "a.example.test", status: "VERIFIED" },
    email: {
      id: "ema-101",
      status: "DELIVERED",
      html: "<script>untrusted tenant A content</script>",
      password: "must-not-leak",
      internalPath: "/srv/private",
    },
    usage: {
      result: [
        {
          date: "2026-12-19",
          sent: 3,
          delivered: 2,
          opened: 1,
          clicked: 0,
          bounced: 0,
          complained: 0,
        },
      ],
      totalCounts: {
        sent: 3,
        delivered: 2,
        opened: 1,
        clicked: 0,
        bounced: 0,
        complained: 0,
      },
    },
    emails: { data: [{ id: "ema-101", latestStatus: "DELIVERED" }], count: 1 },
    suppressions: {
      suppressions: [
        {
          email: "blocked-a@example.test",
          reason: "MANUAL",
          source: "api",
          secret: "drop",
        },
      ],
      page: 1,
      limit: 20,
      total: 1,
      hasNext: false,
    },
    webhooks: [
      {
        id: "wh-tenant-a",
        url: "https://hooks.example.test/a",
        status: "ACTIVE",
        eventTypes: ["email.delivered"],
        secret: "webhook-secret-a",
      },
    ],
    apiKeys: [
      {
        id: 11,
        name: "MCP A",
        permission: "MCP_READ",
        partialToken: "...a",
        token: "raw-token-a",
      },
    ],
    templates: {
      templates: [
        {
          id: "tpl-tenant-a",
          name: "A",
          subject: "Subject A",
          html: "<p>A</p>",
          secret: "template-secret-a",
        },
      ],
      page: 1,
      total: 1,
    },
    forwardingDestinations: [
      {
        id: "dst-tenant-a",
        email: "forward-a@example.test",
        status: "VERIFIED",
      },
    ],
    forwardingAliases: [
      {
        id: "alias-tenant-a",
        address: "alias-a@example.test",
        destinationIds: ["dst-tenant-a"],
      },
    ],
    mxCutoverPlans: [
      {
        id: "mx-plan-tenant-a",
        domain: "a.example.test",
        state: "PLANNED",
        candidateMx: ["mx-a.example.test"],
      },
    ],
    mailboxes: [{ id: "mailbox-tenant-a", address: "inbox-a@example.test" }],
    mailboxLabels: [
      { id: "label-tenant-a", name: "Financeiro", color: "#123456" },
    ],
    mailboxMessages: [{ id: "message-tenant-a", subject: "Tenant A message" }],
  },
  tenantB: {
    domains: [{ id: 202, name: "b.example.test", status: "VERIFIED" }],
    domain: { id: 202, name: "b.example.test", status: "VERIFIED" },
    email: {
      id: "emb-202",
      status: "DELIVERED",
      html: "tenant B content",
    },
    usage: {
      result: [
        {
          date: "2026-12-19",
          sent: 7,
          delivered: 6,
          opened: 2,
          clicked: 1,
          bounced: 0,
          complained: 0,
        },
      ],
      totalCounts: {
        sent: 7,
        delivered: 6,
        opened: 2,
        clicked: 1,
        bounced: 0,
        complained: 0,
      },
    },
    emails: { data: [{ id: "emb-202", latestStatus: "DELIVERED" }], count: 1 },
    suppressions: {
      suppressions: [{ email: "blocked-b@example.test", reason: "BOUNCE" }],
      page: 1,
      limit: 20,
      total: 1,
      hasNext: false,
    },
    webhooks: [
      {
        id: "wh-tenant-b",
        url: "https://hooks.example.test/b",
        status: "ACTIVE",
        secret: "webhook-secret-b",
      },
    ],
    apiKeys: [
      {
        id: 22,
        name: "MCP B",
        permission: "MCP_READ",
        partialToken: "...b",
        token: "raw-token-b",
      },
    ],
    templates: {
      templates: [
        { id: "tpl-tenant-b", name: "B", subject: "Subject B", content: "B" },
      ],
      page: 1,
      total: 1,
    },
    forwardingDestinations: [
      {
        id: "dst-tenant-b",
        email: "forward-b@example.test",
        status: "VERIFIED",
      },
    ],
    forwardingAliases: [
      {
        id: "alias-tenant-b",
        address: "alias-b@example.test",
        destinationIds: ["dst-tenant-b"],
      },
    ],
    mxCutoverPlans: [
      {
        id: "mx-plan-tenant-b",
        domain: "b.example.test",
        state: "PLANNED",
        candidateMx: ["mx-b.example.test"],
      },
    ],
    mailboxes: [{ id: "mailbox-tenant-b", address: "inbox-b@example.test" }],
    mailboxLabels: [
      { id: "label-tenant-b", name: "Operacional", color: "#654321" },
    ],
    mailboxMessages: [{ id: "message-tenant-b", subject: "Tenant B message" }],
  },
};

let apiFixture: Server | undefined;
let mcpFixture: Server | undefined;

const externalConsumerPath = fileURLToPath(
  new URL("../scripts/mcp-external-consumer.mjs", import.meta.url),
);

beforeAll(() => {
  process.env.DZ23_MCP_INTERNAL_SECRET =
    "integration-only-mcp-internal-secret-32-bytes-minimum";
});

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("fixture did not bind");
  return `http://127.0.0.1:${address.port}`;
}

async function close(server: Server | undefined) {
  if (server?.listening)
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
}

async function connectClient(url: string, apiKey: string) {
  const client = new Client({
    name: "dz23-mcp-integration-test",
    version: "0.1.0",
  });
  const transport = new StreamableHTTPClientTransport(new URL(`${url}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${apiKey}` } },
  });
  await client.connect(transport);
  return { client, transport };
}

async function fetchJsonRpc(
  url: string,
  apiKey: string,
  message: Record<string, unknown>,
) {
  const response = await fetch(`${url}/mcp`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
    },
    body: JSON.stringify(message),
  });
  const text = await response.text();
  const jsonText = text.startsWith("event:")
    ? text
        .split(/\r?\n/)
        .find((line) => line.startsWith("data: "))
        ?.slice("data: ".length)
    : text;
  return {
    status: response.status,
    body: jsonText
      ? (JSON.parse(jsonText) as Record<string, unknown>)
      : undefined,
  };
}

async function runExternalConsumer(url: string, apiKey: string) {
  return await new Promise<Record<string, unknown>>((resolve, reject) => {
    const child = spawn(process.execPath, [externalConsumerPath], {
      env: {
        ...process.env,
        DZ23_MCP_API_KEY: apiKey,
        DZ23_MCP_URL: url,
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
        reject(new Error(`external consumer exited ${code}: ${Buffer.concat(stderr).toString("utf8")}`));
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(stdout).toString("utf8")) as Record<string, unknown>);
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

describe("DZ23 MCP protocol and tenant isolation", () => {
  it("works with a fetch-only Streamable HTTP consumer", async () => {
    apiFixture = createServer((request, response) => {
      const key = request.headers.authorization?.replace(/^Bearer\s+/i, "");
      if (key !== keys.tenantA) {
        response.writeHead(403).end(JSON.stringify({ error: "forbidden" }));
        return;
      }
      const pathname = new URL(
        request.url ?? "/",
        "http://dz23-mcp-fixture.local",
      ).pathname;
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
      if (pathname !== "/api/v1/domains") {
        response.writeHead(404).end(JSON.stringify({ error: "not found" }));
        return;
      }
      response
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify(tenantData.tenantA.domains));
    });
    const apiUrl = await listen(apiFixture);
    mcpFixture = createMcpHttpServer(apiUrl);
    const mcpUrl = await listen(mcpFixture);

    const initialized = await fetchJsonRpc(mcpUrl, keys.tenantA, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "fetch-only-consumer", version: "1.0.0" },
      },
    });
    expect(initialized.status).toBe(200);
    expect(initialized.body?.result).toBeDefined();

    const notification = await fetchJsonRpc(mcpUrl, keys.tenantA, {
      jsonrpc: "2.0",
      method: "notifications/initialized",
    });
    expect([200, 202]).toContain(notification.status);

    const tools = await fetchJsonRpc(mcpUrl, keys.tenantA, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
      params: {},
    });
    expect(tools.status).toBe(200);
    expect(JSON.stringify(tools.body)).toContain("list_domains");
    expect(JSON.stringify(tools.body)).toContain("get_capabilities");

    const capabilities = await fetchJsonRpc(mcpUrl, keys.tenantA, {
      jsonrpc: "2.0",
      id: 21,
      method: "tools/call",
      params: { name: "get_capabilities", arguments: {} },
    });
    expect(capabilities.status).toBe(200);
    const capabilityText =
      (capabilities.body?.result as { content?: Array<{ text?: string }> })
        ?.content?.[0]?.text ?? "";
    expect(capabilityText).toContain("authenticated-tenant");
    expect(capabilityText).not.toContain("create_forwarding_alias");
    expect(capabilityText).toContain('"permission":"MCP_READ"');
    expect(capabilityText).toContain("tenantIsolationEnforcedByServer");

    const called = await fetchJsonRpc(mcpUrl, keys.tenantA, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "list_domains", arguments: {} },
    });
    expect(called.status).toBe(200);
    expect(JSON.stringify(called.body)).toContain("a.example.test");
    expect(JSON.stringify(called.body)).not.toContain("b.example.test");
  });

  it("works from an independent native-fetch consumer and reports sanitized metrics", async () => {
    apiFixture = createServer((request, response) => {
      const key = request.headers.authorization?.replace(/^Bearer\s+/i, "");
      if (key !== keys.tenantA) {
        response.writeHead(403).end(JSON.stringify({ error: "forbidden" }));
        return;
      }
      const pathname = new URL(
        request.url ?? "/",
        "http://dz23-mcp-external-fixture.local",
      ).pathname;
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
        response.writeHead(200, { "content-type": "application/json" }).end(
          JSON.stringify(tenantData.tenantA.domains),
        );
        return;
      }
      response.writeHead(404).end(JSON.stringify({ error: "not found" }));
    });
    const apiUrl = await listen(apiFixture);
    mcpFixture = createMcpHttpServer(apiUrl);
    const mcpUrl = await listen(mcpFixture);

    const result = await runExternalConsumer(mcpUrl, keys.tenantA);

    expect(result).toMatchObject({
      client: "native-fetch-jsonrpc",
      domainCount: 1,
      permission: "MCP_READ",
      protocol: "dz23-mcp",
      scope: "authenticated-tenant",
      statusCodes: [200, 200, 200, 200],
    });
    expect(result.toolCount).toBeGreaterThan(0);
    expect(result.latenciesMs).toEqual(
      expect.objectContaining({
        capabilities: expect.any(Number),
        domains: expect.any(Number),
        initialize: expect.any(Number),
        toolsList: expect.any(Number),
      }),
    );
    expect(result.payloadBytes).toEqual(
      expect.objectContaining({
        capabilities: expect.any(Number),
        domains: expect.any(Number),
        initialize: expect.any(Number),
        toolsList: expect.any(Number),
      }),
    );
  });

  // The public route implementation is intentionally outside this MCP slice.
  // This fixture protects the agreed paths and payloads at the MCP boundary;
  // the web API's own route tests remain the source of truth for persistence.
  it("lists read and operational tools and isolates every tool by tenant", async () => {
    apiFixture = createServer(async (request, response) => {
      const authorization = request.headers.authorization;
      const key = authorization?.replace(/^Bearer\s+/i, "");
      const tenant =
        key === keys.tenantA || key === keys.writeA
          ? "tenantA"
          : key === keys.tenantB
            ? "tenantB"
            : undefined;

      if (!tenant || key === keys.revoked || key === keys.noReadScope) {
        response
          .writeHead(403, { "content-type": "application/json" })
          .end(JSON.stringify({ error: "forbidden" }));
        return;
      }

      const data = tenantData[tenant];
      const requestUrl = new URL(request.url ?? "/", "http://fixture");
      const requestBody = await new Promise<string>((resolve) => {
        const chunks: Buffer[] = [];
        request.on("data", (chunk: Buffer) => chunks.push(chunk));
        request.on("end", () =>
          resolve(Buffer.concat(chunks).toString("utf8")),
        );
      });
      let payload: unknown;
      if (requestUrl.pathname === "/api/v1/mcp/capabilities") {
        response.writeHead(200, { "content-type": "application/json" }).end(
          JSON.stringify({
            protocol: "dz23-mcp",
            version: "0.1.0",
            scope: "authenticated-tenant",
            permission: key === keys.writeA ? "MCP_WRITE" : "MCP_READ",
            modules: { send: true, forward: true, mailbox: true },
          }),
        );
        return;
      }
      if (
        request.method === "POST" &&
        requestUrl.pathname === "/api/v1/emails" &&
        key === keys.writeA
      ) {
        expect(request.headers["idempotency-key"]).toBe("send-idempotency-001");
        expect(JSON.parse(requestBody)).toMatchObject({
          from: "sender@new.example.test",
          to: "recipient@example.test",
          subject: "MCP send confirmation",
          text: "confirmed send",
        });
        payload = { emailId: "ema-created-303" };
      } else if (
        request.method === "POST" &&
        requestUrl.pathname === "/api/v1/domains" &&
        key === keys.writeA
      ) {
        expect(request.headers["idempotency-key"]).toBe("idempotency-key-002");
        expect(JSON.parse(requestBody)).toEqual({
          name: "new.example.test",
          region: "us-east-1",
        });
        payload = { id: 303, name: "new.example.test", status: "PENDING" };
      } else if (
        request.method === "PUT" &&
        requestUrl.pathname === "/api/v1/domains/303/verify" &&
        key === keys.writeA
      ) {
        expect(request.headers["idempotency-key"]).toBe("domain-verify-001");
        expect(JSON.parse(requestBody)).toEqual({});
        expect(request.headers["x-dz23-mcp-tool"]).toBe("verify_domain");
        payload = { message: "Domain verification started" };
      } else if (
        request.method === "DELETE" &&
        requestUrl.pathname === "/api/v1/domains/303" &&
        key === keys.writeA
      ) {
        expect(request.headers["idempotency-key"]).toBe("domain-delete-001");
        expect(request.headers["x-dz23-mcp-tool"]).toBe("delete_domain");
        payload = {
          id: 303,
          success: true,
          message: "Domain deleted successfully",
        };
      } else if (
        request.method === "POST" &&
        requestUrl.pathname === "/api/v1/forwarding/destinations" &&
        key === keys.writeA
      ) {
        expect(request.headers["idempotency-key"]).toBe(
          "forward-destination-001",
        );
        expect(JSON.parse(requestBody)).toEqual({
          email: "forward-new@example.test",
        });
        expect(request.headers["x-dz23-mcp-tool"]).toBe(
          "create_forwarding_destination",
        );
        payload = {
          id: "dst-created-303",
          email: "forward-new@example.test",
          status: "PENDING",
        };
      } else if (
        request.method === "POST" &&
        requestUrl.pathname === "/api/v1/forwarding/aliases" &&
        key === keys.writeA
      ) {
        expect(request.headers["idempotency-key"]).toBe("forward-alias-001");
        expect(JSON.parse(requestBody)).toEqual({
          address: "alias-new@example.test",
          destinationIds: ["dst-created-303"],
        });
        expect(request.headers["x-dz23-mcp-tool"]).toBe(
          "create_forwarding_alias",
        );
        payload = {
          id: "alias-created-303",
          address: "alias-new@example.test",
          destinationIds: ["dst-created-303"],
        };
      } else if (
        request.method === "DELETE" &&
        requestUrl.pathname ===
          "/api/v1/forwarding/destinations/dst-created-303" &&
        key === keys.writeA
      ) {
        expect(request.headers["idempotency-key"]).toBe("forward-revoke-001");
        expect(request.headers["x-dz23-mcp-tool"]).toBe(
          "revoke_forwarding_destination",
        );
        payload = { id: "dst-created-303", success: true };
      } else if (
        request.method === "POST" &&
        requestUrl.pathname === "/api/v1/forwarding/mx-cutover-plans" &&
        key === keys.writeA
      ) {
        expect(request.headers["idempotency-key"]).toBe("mx-cutover-plan-001");
        expect(JSON.parse(requestBody)).toEqual({
          domain: "new.example.test",
          previousMx: ["old.example.test"],
          candidateMx: ["mx.new.example.test"],
        });
        expect(request.headers["x-dz23-mcp-tool"]).toBe(
          "create_mx_cutover_plan",
        );
        payload = {
          id: "mx-plan-created-303",
          domain: "new.example.test",
          state: "PLANNED",
        };
      } else if (
        request.method === "POST" &&
        /^\/api\/v1\/forwarding\/mx-cutover-plans\/mx-plan-created-303\/(verify|parallel|activate|rollback)$/.test(
          requestUrl.pathname,
        ) &&
        key === keys.writeA
      ) {
        const action = requestUrl.pathname.split("/").at(-1);
        expect(request.headers["idempotency-key"]).toBe(
          `mx-cutover-${action}-001`,
        );
        expect(request.headers["x-dz23-mcp-tool"]).toBe(
          action === "verify"
            ? "verify_mx_cutover_plan"
            : action === "parallel"
              ? "begin_mx_cutover_parallel"
              : `${action}_mx_cutover`,
        );
        payload = { plan: { id: "mx-plan-created-303", state: action } };
      } else if (
        request.method === "POST" &&
        requestUrl.pathname === "/api/v1/webhooks" &&
        key === keys.writeA
      ) {
        payload = {
          id: "wh-created-303",
          url: "https://hooks.example.test/created",
          description: null,
          eventTypes: ["email.delivered"],
          domainIds: [],
          status: "ACTIVE",
          createdAt: "2026-12-19T00:00:00.000Z",
          updatedAt: "2026-12-19T00:00:00.000Z",
          secret: "one-time-webhook-secret",
          teamId: 303,
          internalConfig: "drop-me",
        };
      } else if (
        request.method === "POST" &&
        requestUrl.pathname === "/api/v1/api-keys" &&
        key === keys.writeA
      ) {
        payload = {
          id: 33,
          name: "Created MCP key",
          permission: "MCP_READ",
          partialToken: "...303",
          domainId: null,
          createdAt: "2026-12-19T00:00:00.000Z",
          lastUsed: null,
          token: "one-time-api-token",
          teamId: 303,
          hashedToken: "drop-me",
        };
      } else if (
        request.method === "POST" &&
        requestUrl.pathname === "/api/v1/suppressions" &&
        key === keys.writeA
      ) {
        payload = {
          email: "blocked-created@example.test",
          reason: "MANUAL",
          source: "api",
          createdAt: "2026-12-19T00:00:00.000Z",
          updatedAt: "2026-12-19T00:00:00.000Z",
          teamId: 303,
          internalId: "drop-me",
        };
      } else if (
        request.method === "POST" &&
        requestUrl.pathname === "/api/v1/templates" &&
        key === keys.writeA
      ) {
        payload = {
          id: "tpl-created-303",
          name: "Created",
          subject: "Created subject",
          html: "<p>Created</p>",
          content: null,
          createdAt: "2026-12-19T00:00:00.000Z",
          updatedAt: "2026-12-19T00:00:00.000Z",
          teamId: 303,
          internalId: "drop-me",
        };
      } else if (
        request.method === "POST" &&
        requestUrl.pathname === "/api/v1/mailboxes/mailbox-tenant-a/labels" &&
        key === keys.writeA
      ) {
        expect(request.headers["idempotency-key"]).toBe("mailbox-label-001");
        expect(request.headers["x-dz23-mcp-tool"]).toBe("create_mailbox_label");
        payload = {
          id: "label-created-303",
          name: "Projetos",
          color: "#abcdef",
        };
      } else if (
        request.method === "POST" &&
        requestUrl.pathname ===
          "/api/v1/mailboxes/mailbox-tenant-a/drafts/draft-created-303/send" &&
        key === keys.writeA
      ) {
        expect(request.headers["idempotency-key"]).toBe(
          "mailbox-draft-send-001",
        );
        expect(request.headers["x-dz23-mcp-tool"]).toBe("send_mailbox_draft");
        payload = {
          emailId: "email-draft-303",
          message: {
            id: "draft-created-303",
            messageId: "sent-email-draft-303",
            threadId: "thread-303",
            folder: "SENT",
          },
        };
      } else if (
        request.method === "POST" &&
        requestUrl.pathname === "/api/v1/mailboxes/mailbox-tenant-a/drafts" &&
        key === keys.writeA
      ) {
        expect(request.headers["idempotency-key"]).toBe("mailbox-draft-001");
        expect(request.headers["x-dz23-mcp-tool"]).toBe("create_mailbox_draft");
        expect(JSON.parse(requestBody)).toEqual({
          to: ["recipient@example.test"],
          subject: "MCP draft",
          text: "draft body",
        });
        payload = {
          id: "draft-created-303",
          messageId: "draft-message-303",
          subject: "MCP draft",
          folder: "DRAFTS",
          updatedAt: "2026-12-19T00:00:00.000Z",
          teamId: 303,
          internalSecret: "drop-me",
        };
      } else if (
        request.method === "PATCH" &&
        requestUrl.pathname ===
          "/api/v1/mailboxes/mailbox-tenant-a/drafts/draft-created-303" &&
        key === keys.writeA
      ) {
        expect(request.headers["idempotency-key"]).toBe(
          "mailbox-draft-update-001",
        );
        expect(request.headers["x-dz23-mcp-tool"]).toBe("update_mailbox_draft");
        payload = {
          id: "draft-created-303",
          messageId: "draft-message-303",
          subject: "MCP draft updated",
          folder: "DRAFTS",
          updatedAt: "2026-12-19T00:01:00.000Z",
          teamId: 303,
          internalSecret: "drop-me",
        };
      } else if (
        request.method === "DELETE" &&
        requestUrl.pathname ===
          "/api/v1/mailboxes/mailbox-tenant-a/drafts/draft-created-303" &&
        key === keys.writeA
      ) {
        expect(request.headers["idempotency-key"]).toBe(
          "mailbox-draft-delete-001",
        );
        expect(request.headers["x-dz23-mcp-tool"]).toBe("delete_mailbox_draft");
        payload = { deleted: true, id: "draft-created-303" };
      } else if (requestUrl.pathname === "/api/v1/forwarding/destinations")
        payload = data.forwardingDestinations;
      else if (requestUrl.pathname === "/api/v1/forwarding/aliases")
        payload = data.forwardingAliases;
      else if (requestUrl.pathname === "/api/v1/forwarding/mx-cutover-plans")
        payload = data.mxCutoverPlans;
      else if (requestUrl.pathname === "/api/v1/suppressions")
        payload = data.suppressions;
      else if (requestUrl.pathname === "/api/v1/webhooks")
        payload = data.webhooks;
      else if (/^\/api\/v1\/webhooks\/[^/]+$/.test(requestUrl.pathname))
        payload = data.webhooks[0];
      else if (requestUrl.pathname === "/api/v1/api-keys")
        payload = data.apiKeys;
      else if (requestUrl.pathname === "/api/v1/templates")
        payload = data.templates;
      else if (requestUrl.pathname === "/api/v1/mailboxes")
        payload = data.mailboxes;
      else if (
        /^\/api\/v1\/mailboxes\/[^/]+\/labels$/.test(requestUrl.pathname)
      )
        payload = data.mailboxLabels;
      else if (
        /^\/api\/v1\/mailboxes\/[^/]+\/messages$/.test(requestUrl.pathname)
      )
        payload = {
          data: data.mailboxMessages,
          count: data.mailboxMessages.length,
        };
      else if (
        /^\/api\/v1\/mailboxes\/[^/]+\/messages\/[^/]+$/.test(
          requestUrl.pathname,
        )
      )
        payload = data.mailboxMessages[0];
      else if (
        /^\/api\/v1\/forwarding\/mx-cutover-plans\/[^/]+$/.test(
          requestUrl.pathname,
        )
      )
        payload = data.mxCutoverPlans[0];
      else if (requestUrl.pathname === "/api/v1/domains")
        payload = data.domains;
      else if (
        requestUrl.pathname === "/api/v1/domains/101" &&
        tenant === "tenantA"
      )
        payload = data.domain;
      else if (
        requestUrl.pathname === "/api/v1/domains/202" &&
        tenant === "tenantB"
      )
        payload = data.domain;
      else if (
        requestUrl.pathname === "/api/v1/emails/ema-101" &&
        tenant === "tenantA"
      )
        payload = data.email;
      else if (
        requestUrl.pathname === "/api/v1/emails/emb-202" &&
        tenant === "tenantB"
      )
        payload = data.email;
      else if (requestUrl.pathname === "/api/v1/analytics/email-time-series")
        payload = data.usage;
      else if (requestUrl.pathname === "/api/v1/emails") payload = data.emails;
      if (requestUrl.pathname === "/api/v1/emails/error") {
        response
          .writeHead(500, { "content-type": "application/json" })
          .end(JSON.stringify({ error: "secret upstream diagnostic" }));
        return;
      }
      if (payload !== undefined) {
        response
          .writeHead(200, { "content-type": "application/json" })
          .end(JSON.stringify(payload));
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
      const listedTools = await tenantAClient.client.listTools();
      expect(listedTools.tools.map((tool) => tool.name).sort()).toEqual([
        "get_capabilities",
        "get_domain_status",
        "get_email_status",
        "get_mailbox_message",
        "get_usage",
        "get_webhook",
        "inspect_mx_cutover_plan",
        "list_api_keys",
        "list_domains",
        "list_emails",
        "list_forwarding_aliases",
        "list_forwarding_destinations",
        "list_mailbox_filters",
        "list_mailbox_labels",
        "list_mailbox_messages",
        "list_mailboxes",
        "list_mx_cutover_plans",
        "list_suppressions",
        "list_templates",
        "list_webhooks",
      ]);

      const [tenantA, tenantB] = await Promise.all([
        tenantAClient.client.callTool({ name: "list_domains", arguments: {} }),
        tenantBClient.client.callTool({ name: "list_domains", arguments: {} }),
      ]);

      expect(JSON.stringify(tenantA)).toContain("a.example.test");
      expect(JSON.stringify(tenantA)).not.toContain("b.example.test");
      expect(JSON.stringify(tenantB)).toContain("b.example.test");
      expect(JSON.stringify(tenantB)).not.toContain("a.example.test");

      const tenantATools = await Promise.all([
        tenantAClient.client.callTool({
          name: "get_domain_status",
          arguments: { domainId: 101 },
        }),
        tenantAClient.client.callTool({
          name: "get_email_status",
          arguments: { emailId: "ema-101" },
        }),
        tenantAClient.client.callTool({
          name: "get_usage",
          arguments: { days: "30" },
        }),
        tenantAClient.client.callTool({
          name: "list_emails",
          arguments: { page: 1, limit: 20 },
        }),
        tenantAClient.client.callTool({
          name: "list_suppressions",
          arguments: { page: 1, limit: 20 },
        }),
        tenantAClient.client.callTool({ name: "list_webhooks", arguments: {} }),
        tenantAClient.client.callTool({
          name: "get_webhook",
          arguments: { webhookId: "wh-tenant-a" },
        }),
        tenantAClient.client.callTool({ name: "list_api_keys", arguments: {} }),
        tenantAClient.client.callTool({
          name: "list_templates",
          arguments: { page: 1 },
        }),
        tenantAClient.client.callTool({
          name: "list_forwarding_destinations",
          arguments: {},
        }),
        tenantAClient.client.callTool({
          name: "list_forwarding_aliases",
          arguments: {},
        }),
        tenantAClient.client.callTool({
          name: "list_mx_cutover_plans",
          arguments: {},
        }),
        tenantAClient.client.callTool({
          name: "inspect_mx_cutover_plan",
          arguments: { id: "mx-plan-tenant-a" },
        }),
        tenantAClient.client.callTool({
          name: "list_mailboxes",
          arguments: {},
        }),
        tenantAClient.client.callTool({
          name: "list_mailbox_labels",
          arguments: { mailboxId: "mailbox-tenant-a" },
        }),
        tenantAClient.client.callTool({
          name: "list_mailbox_messages",
          arguments: { mailboxId: "mailbox-tenant-a", limit: 10 },
        }),
        tenantAClient.client.callTool({
          name: "get_mailbox_message",
          arguments: {
            mailboxId: "mailbox-tenant-a",
            messageId: "message-tenant-a",
          },
        }),
      ]);
      const tenantBTools = await Promise.all([
        tenantBClient.client.callTool({
          name: "get_domain_status",
          arguments: { domainId: 202 },
        }),
        tenantBClient.client.callTool({
          name: "get_email_status",
          arguments: { emailId: "emb-202" },
        }),
        tenantBClient.client.callTool({
          name: "get_usage",
          arguments: { days: "30" },
        }),
        tenantBClient.client.callTool({
          name: "list_emails",
          arguments: { page: 1, limit: 20 },
        }),
        tenantBClient.client.callTool({
          name: "list_suppressions",
          arguments: { page: 1, limit: 20 },
        }),
        tenantBClient.client.callTool({ name: "list_webhooks", arguments: {} }),
        tenantBClient.client.callTool({
          name: "get_webhook",
          arguments: { webhookId: "wh-tenant-b" },
        }),
        tenantBClient.client.callTool({ name: "list_api_keys", arguments: {} }),
        tenantBClient.client.callTool({
          name: "list_templates",
          arguments: { page: 1 },
        }),
        tenantBClient.client.callTool({
          name: "list_forwarding_destinations",
          arguments: {},
        }),
        tenantBClient.client.callTool({
          name: "list_forwarding_aliases",
          arguments: {},
        }),
        tenantBClient.client.callTool({
          name: "list_mx_cutover_plans",
          arguments: {},
        }),
        tenantBClient.client.callTool({
          name: "list_mailboxes",
          arguments: {},
        }),
        tenantBClient.client.callTool({
          name: "list_mailbox_messages",
          arguments: { mailboxId: "mailbox-tenant-b" },
        }),
      ]);
      const tenantAText = JSON.stringify(tenantATools);
      const tenantBText = JSON.stringify(tenantBTools);
      expect(tenantAText).toContain('\\"sent\\":3');
      expect(tenantAText).not.toContain('\\"sent\\":7');
      expect(tenantAText).toContain("untrustedContent");
      expect(tenantAText).toContain("forward-a@example.test");
      expect(tenantAText).toContain("mx-plan-tenant-a");
      expect(tenantAText).toContain("mailbox-tenant-a");
      expect(tenantAText).toContain("message-tenant-a");
      expect(tenantAText).toContain("blocked-a@example.test");
      expect(tenantAText).toContain("wh-tenant-a");
      expect(tenantAText).toContain("tpl-tenant-a");
      expect(tenantAText).not.toContain("webhook-secret-a");
      expect(tenantAText).not.toContain("raw-token-a");
      expect(tenantAText).not.toContain("template-secret-a");
      expect(tenantAText).not.toContain("blocked-b@example.test");
      expect(tenantAText).not.toContain("wh-tenant-b");
      expect(tenantAText).not.toContain("tpl-tenant-b");
      expect(tenantAText).not.toContain("mailbox-tenant-b");
      expect(tenantAText).not.toContain("mx-plan-tenant-b");
      expect(tenantAText).not.toContain("forward-b@example.test");
      expect(tenantBText).toContain('\\"sent\\":7');
      expect(tenantBText).not.toContain('\\"sent\\":3');
      expect(tenantBText).toContain("forward-b@example.test");
      expect(tenantBText).toContain("mx-plan-tenant-b");
      expect(tenantBText).toContain("mailbox-tenant-b");
      expect(tenantBText).toContain("message-tenant-b");
      expect(tenantBText).toContain("blocked-b@example.test");
      expect(tenantBText).toContain("wh-tenant-b");
      expect(tenantBText).toContain("tpl-tenant-b");
      expect(tenantBText).not.toContain("webhook-secret-b");
      expect(tenantBText).not.toContain("raw-token-b");
      expect(tenantBText).not.toContain("blocked-a@example.test");
      expect(tenantBText).not.toContain("wh-tenant-a");
      expect(tenantBText).not.toContain("tpl-tenant-a");
      expect(tenantBText).not.toContain("mailbox-tenant-a");
      expect(tenantBText).not.toContain("mx-plan-tenant-a");
      expect(tenantBText).not.toContain("forward-a@example.test");
    } finally {
      await tenantAClient.transport.close();
      await tenantBClient.transport.close();
    }

    const writeClient = await connectClient(mcpUrl, keys.writeA);
    try {
      const writeCatalog = await writeClient.client.listTools();
      const writeToolNames = new Set(
        writeCatalog.tools.map((tool) => tool.name),
      );
      const prohibitedTools = [
        "billing",
        "oracle_query",
        "tcp25_connect",
        "production_deploy",
        "execute_sql",
      ];
      for (const toolName of prohibitedTools) {
        expect(writeToolNames.has(toolName)).toBe(false);
        const denied = await writeClient.client.callTool({
          name: toolName,
          arguments: {},
        });
        expect(denied).toMatchObject({ isError: true });
      }

      const missingConfirmation = await writeClient.client.callTool({
        name: "create_domain",
        arguments: {
          name: "new.example.test",
          region: "us-east-1",
          idempotencyKey: "idempotency-key-001",
        },
      });
      expect(missingConfirmation).toMatchObject({ isError: true });
      expect(JSON.stringify(missingConfirmation)).toContain(
        "confirmationRequired",
      );
      const created = await writeClient.client.callTool({
        name: "create_domain",
        arguments: {
          name: "new.example.test",
          region: "us-east-1",
          confirm: true,
          idempotencyKey: "idempotency-key-002",
        },
      });
      expect(JSON.stringify(created)).toContain("new.example.test");

      const createdWebhook = await writeClient.client.callTool({
        name: "create_webhook",
        arguments: {
          url: "https://hooks.example.test/created",
          eventTypes: ["email.delivered"],
          confirm: true,
          idempotencyKey: "webhook-create-001",
        },
      });
      const createdWebhookText = JSON.stringify(createdWebhook);
      expect(createdWebhookText).toContain("wh-created-303");
      expect(createdWebhookText).toContain("one-time-webhook-secret");
      expect(createdWebhookText).not.toContain("internalConfig");
      expect(createdWebhookText).not.toContain("teamId");

      const createdApiKey = await writeClient.client.callTool({
        name: "create_api_key",
        arguments: {
          name: "Created MCP key",
          permission: "MCP_READ",
          confirm: true,
          idempotencyKey: "api-key-create-001",
        },
      });
      const createdApiKeyText = JSON.stringify(createdApiKey);
      expect(createdApiKeyText).toContain("one-time-api-token");
      expect(createdApiKeyText).not.toContain("hashedToken");
      expect(createdApiKeyText).not.toContain("teamId");

      const createdSuppression = await writeClient.client.callTool({
        name: "create_suppression",
        arguments: {
          email: "blocked-created@example.test",
          reason: "MANUAL",
          confirm: true,
          idempotencyKey: "suppression-create-001",
        },
      });
      const createdSuppressionText = JSON.stringify(createdSuppression);
      expect(createdSuppressionText).toContain("blocked-created@example.test");
      expect(createdSuppressionText).not.toContain("internalId");
      expect(createdSuppressionText).not.toContain("teamId");

      const createdTemplate = await writeClient.client.callTool({
        name: "create_template",
        arguments: {
          name: "Created",
          subject: "Created subject",
          html: "<p>Created</p>",
          confirm: true,
          idempotencyKey: "template-create-001",
        },
      });
      const createdTemplateText = JSON.stringify(createdTemplate);
      expect(createdTemplateText).toContain("tpl-created-303");
      expect(createdTemplateText).not.toContain("internalId");
      expect(createdTemplateText).not.toContain("teamId");

      const missingVerifyConfirmation = await writeClient.client.callTool({
        name: "verify_domain",
        arguments: { domainId: 303, idempotencyKey: "domain-verify-001" },
      });
      expect(missingVerifyConfirmation).toMatchObject({ isError: true });
      expect(JSON.stringify(missingVerifyConfirmation)).toContain(
        "confirmationRequired",
      );
      const verified = await writeClient.client.callTool({
        name: "verify_domain",
        arguments: {
          domainId: 303,
          confirm: true,
          idempotencyKey: "domain-verify-001",
        },
      });
      expect(JSON.stringify(verified)).toContain("verification started");

      const missingDeleteConfirmation = await writeClient.client.callTool({
        name: "delete_domain",
        arguments: { domainId: 303, idempotencyKey: "domain-delete-001" },
      });
      expect(missingDeleteConfirmation).toMatchObject({ isError: true });
      expect(JSON.stringify(missingDeleteConfirmation)).toContain(
        "confirmationRequired",
      );
      const deleted = await writeClient.client.callTool({
        name: "delete_domain",
        arguments: {
          domainId: 303,
          confirm: true,
          idempotencyKey: "domain-delete-001",
        },
      });
      expect(JSON.stringify(deleted)).toContain("Domain deleted successfully");

      const missingSendConfirmation = await writeClient.client.callTool({
        name: "send_email",
        arguments: {
          from: "sender@new.example.test",
          to: "recipient@example.test",
          subject: "MCP send confirmation",
          text: "confirmation required",
          idempotencyKey: "send-idempotency-001",
        },
      });
      expect(missingSendConfirmation).toMatchObject({ isError: true });
      expect(JSON.stringify(missingSendConfirmation)).toContain(
        "confirmationRequired",
      );

      const sent = await writeClient.client.callTool({
        name: "send_email",
        arguments: {
          from: "sender@new.example.test",
          to: "recipient@example.test",
          subject: "MCP send confirmation",
          text: "confirmed send",
          confirm: true,
          idempotencyKey: "send-idempotency-001",
        },
      });
      expect(JSON.stringify(sent)).toContain("ema-created-303");

      const missingDestinationConfirmation = await writeClient.client.callTool({
        name: "create_forwarding_destination",
        arguments: {
          email: "forward-new@example.test",
          idempotencyKey: "forward-destination-001",
        },
      });
      expect(missingDestinationConfirmation).toMatchObject({ isError: true });
      expect(JSON.stringify(missingDestinationConfirmation)).toContain(
        "confirmationRequired",
      );

      const createdDestination = await writeClient.client.callTool({
        name: "create_forwarding_destination",
        arguments: {
          email: "forward-new@example.test",
          confirm: true,
          idempotencyKey: "forward-destination-001",
        },
      });
      expect(JSON.stringify(createdDestination)).toContain("dst-created-303");

      const missingAliasConfirmation = await writeClient.client.callTool({
        name: "create_forwarding_alias",
        arguments: {
          address: "alias-new@example.test",
          destinationIds: ["dst-created-303"],
          idempotencyKey: "forward-alias-001",
        },
      });
      expect(missingAliasConfirmation).toMatchObject({ isError: true });
      expect(JSON.stringify(missingAliasConfirmation)).toContain(
        "confirmationRequired",
      );

      const createdAlias = await writeClient.client.callTool({
        name: "create_forwarding_alias",
        arguments: {
          address: "alias-new@example.test",
          destinationIds: ["dst-created-303"],
          confirm: true,
          idempotencyKey: "forward-alias-001",
        },
      });
      expect(JSON.stringify(createdAlias)).toContain("alias-created-303");

      const missingRevokeConfirmation = await writeClient.client.callTool({
        name: "revoke_forwarding_destination",
        arguments: {
          destinationId: "dst-created-303",
          idempotencyKey: "forward-revoke-001",
        },
      });
      expect(missingRevokeConfirmation).toMatchObject({ isError: true });
      expect(JSON.stringify(missingRevokeConfirmation)).toContain(
        "confirmationRequired",
      );

      const revokedDestination = await writeClient.client.callTool({
        name: "revoke_forwarding_destination",
        arguments: {
          destinationId: "dst-created-303",
          confirm: true,
          idempotencyKey: "forward-revoke-001",
        },
      });
      expect(JSON.stringify(revokedDestination)).toContain("dst-created-303");

      const createdMxPlan = await writeClient.client.callTool({
        name: "create_mx_cutover_plan",
        arguments: {
          domain: "new.example.test",
          previousMx: ["old.example.test"],
          candidateMx: ["mx.new.example.test"],
          confirm: true,
          idempotencyKey: "mx-cutover-plan-001",
        },
      });
      expect(JSON.stringify(createdMxPlan)).toContain("mx-plan-created-303");

      for (const [name, idempotencyKey] of [
        ["verify_mx_cutover_plan", "mx-cutover-verify-001"],
        ["begin_mx_cutover_parallel", "mx-cutover-parallel-001"],
        ["activate_mx_cutover", "mx-cutover-activate-001"],
        ["rollback_mx_cutover", "mx-cutover-rollback-001"],
      ] as const) {
        const result = await writeClient.client.callTool({
          name,
          arguments: {
            id: "mx-plan-created-303",
            confirm: true,
            idempotencyKey,
          },
        });
        expect(JSON.stringify(result)).toContain("mx-plan-created-303");
      }

      const missingLabelConfirmation = await writeClient.client.callTool({
        name: "create_mailbox_label",
        arguments: {
          mailboxId: "mailbox-tenant-a",
          name: "Projetos",
          idempotencyKey: "mailbox-label-001",
        },
      });
      expect(missingLabelConfirmation).toMatchObject({ isError: true });
      const createdLabel = await writeClient.client.callTool({
        name: "create_mailbox_label",
        arguments: {
          mailboxId: "mailbox-tenant-a",
          name: "Projetos",
          color: "#abcdef",
          confirm: true,
          idempotencyKey: "mailbox-label-001",
        },
      });
      expect(JSON.stringify(createdLabel)).toContain("label-created-303");

      const missingDraftConfirmation = await writeClient.client.callTool({
        name: "create_mailbox_draft",
        arguments: {
          mailboxId: "mailbox-tenant-a",
          to: ["recipient@example.test"],
          idempotencyKey: "mailbox-draft-001",
        },
      });
      expect(missingDraftConfirmation).toMatchObject({ isError: true });
      const createdDraft = await writeClient.client.callTool({
        name: "create_mailbox_draft",
        arguments: {
          mailboxId: "mailbox-tenant-a",
          to: ["recipient@example.test"],
          subject: "MCP draft",
          text: "draft body",
          confirm: true,
          idempotencyKey: "mailbox-draft-001",
        },
      });
      expect(JSON.stringify(createdDraft)).toContain("draft-created-303");
      expect(JSON.stringify(createdDraft)).not.toContain("internalSecret");
      expect(JSON.stringify(createdDraft)).not.toContain("teamId");
      const missingMailboxDraftSendConfirmation =
        await writeClient.client.callTool({
          name: "send_mailbox_draft",
          arguments: {
            mailboxId: "mailbox-tenant-a",
            messageId: "draft-created-303",
            idempotencyKey: "mailbox-draft-send-001",
          },
        });
      expect(missingMailboxDraftSendConfirmation).toMatchObject({
        isError: true,
      });
      expect(JSON.stringify(missingMailboxDraftSendConfirmation)).toContain(
        "confirmationRequired",
      );

      const sentMailboxDraft = await writeClient.client.callTool({
        name: "send_mailbox_draft",
        arguments: {
          mailboxId: "mailbox-tenant-a",
          messageId: "draft-created-303",
          confirm: true,
          idempotencyKey: "mailbox-draft-send-001",
        },
      });
      expect(JSON.stringify(sentMailboxDraft)).toContain("email-draft-303");
      const updatedDraft = await writeClient.client.callTool({
        name: "update_mailbox_draft",
        arguments: {
          mailboxId: "mailbox-tenant-a",
          messageId: "draft-created-303",
          to: ["recipient@example.test"],
          subject: "MCP draft updated",
          text: "updated body",
          confirm: true,
          idempotencyKey: "mailbox-draft-update-001",
        },
      });
      expect(JSON.stringify(updatedDraft)).toContain("MCP draft updated");
      const deletedDraft = await writeClient.client.callTool({
        name: "delete_mailbox_draft",
        arguments: {
          mailboxId: "mailbox-tenant-a",
          messageId: "draft-created-303",
          confirm: true,
          idempotencyKey: "mailbox-draft-delete-001",
        },
      });
      expect(JSON.stringify(deletedDraft)).toContain("draft-created-303");
    } finally {
      await writeClient.transport.close();
    }

    await expect(connectClient(mcpUrl, keys.revoked)).rejects.toThrow();
    await expect(connectClient(mcpUrl, keys.noReadScope)).rejects.toThrow();
  }, 15_000);

  it("marks message content as untrusted and sanitizes upstream errors", async () => {
    apiFixture = createServer((request, response) => {
      const key = request.headers.authorization?.replace(/^Bearer\s+/i, "");
      if (key !== keys.tenantA) {
        response.writeHead(403).end(JSON.stringify({ error: "forbidden" }));
        return;
      }
      if (request.url === "/api/v1/mcp/capabilities") {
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
      if (request.url === "/api/v1/emails/error") {
        response
          .writeHead(502, { "content-type": "application/json" })
          .end(JSON.stringify({ error: "secret upstream diagnostic" }));
        return;
      }
      response
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify(tenantData.tenantA.email));
    });
    const apiUrl = await listen(apiFixture);
    mcpFixture = createMcpHttpServer(apiUrl);
    const mcpUrl = await listen(mcpFixture);
    const client = await connectClient(mcpUrl, keys.tenantA);
    try {
      const message = await client.client.callTool({
        name: "get_email_status",
        arguments: { emailId: "ema-101" },
      });
      expect(JSON.stringify(message)).toContain("untrustedContent");
      expect(JSON.stringify(message)).toContain("untrusted tenant A content");
      expect(JSON.stringify(message)).not.toContain("must-not-leak");
      expect(JSON.stringify(message)).not.toContain("internalPath");

      const error = await client.client.callTool({
        name: "get_email_status",
        arguments: { emailId: "error" },
      });
      expect(error).toMatchObject({ isError: true });
      expect(JSON.stringify(error)).not.toContain("secret upstream diagnostic");
    } finally {
      await client.transport.close();
    }
  });

  it("requires confirmation before every mutable tool reaches the public API", async () => {
    let unexpectedApiCall = false;
    apiFixture = createServer((request, response) => {
      if (request.url === "/api/v1/mcp/capabilities") {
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
      unexpectedApiCall = true;
      response.writeHead(500, { "content-type": "application/json" }).end(
        JSON.stringify({
          error: "mutation reached fixture without confirmation",
        }),
      );
    });
    const apiUrl = await listen(apiFixture);
    mcpFixture = createMcpHttpServer(apiUrl);
    const mcpUrl = await listen(mcpFixture);
    const client = await connectClient(mcpUrl, keys.writeA);

    const cases: Array<[string, Record<string, unknown>]> = [
      [
        "send_email",
        {
          from: "a@example.test",
          to: "b@example.test",
          subject: "x",
          text: "x",
        },
      ],
      ["create_domain", { name: "new.example.test", region: "us-east-1" }],
      ["verify_domain", { domainId: 303 }],
      ["delete_domain", { domainId: 303 }],
      ["create_forwarding_destination", { email: "f@example.test" }],
      [
        "create_forwarding_alias",
        { address: "alias@example.test", destinationIds: ["dst-303"] },
      ],
      ["revoke_forwarding_destination", { destinationId: "dst-303" }],
      [
        "create_mx_cutover_plan",
        {
          domain: "new.example.test",
          previousMx: ["old.example.test"],
          candidateMx: ["mx.example.test"],
        },
      ],
      ["verify_mx_cutover_plan", { id: "mx-303" }],
      ["begin_mx_cutover_parallel", { id: "mx-303" }],
      ["activate_mx_cutover", { id: "mx-303" }],
      ["rollback_mx_cutover", { id: "mx-303" }],
      [
        "create_webhook",
        {
          url: "https://hooks.example.test/a",
          eventTypes: ["email.delivered"],
        },
      ],
      [
        "update_webhook",
        { webhookId: "wh-303", url: "https://hooks.example.test/b" },
      ],
      ["set_webhook_status", { webhookId: "wh-303", status: "PAUSED" }],
      ["delete_webhook", { webhookId: "wh-303" }],
      ["create_api_key", { name: "MCP test", permission: "MCP_READ" }],
      ["delete_api_key", { keyId: 303 }],
      [
        "create_suppression",
        { email: "blocked@example.test", reason: "MANUAL" },
      ],
      ["delete_suppression", { email: "blocked@example.test" }],
      ["create_template", { name: "T", subject: "Subject" }],
      ["update_template", { templateId: "tpl-303", subject: "Updated" }],
      ["delete_template", { templateId: "tpl-303" }],
      ["create_mailbox", { address: "box@example.test" }],
      ["create_mailbox_label", { mailboxId: "mailbox-303", name: "Projetos" }],
      [
        "save_mailbox_filter",
        {
          mailboxId: "mailbox-303",
          name: "Finance",
          field: "subject",
          operator: "contains",
          value: "invoice",
          action: "archive",
        },
      ],
      [
        "create_mailbox_draft",
        { mailboxId: "mailbox-303", to: ["b@example.test"], subject: "Draft" },
      ],
      [
        "update_mailbox_draft",
        {
          mailboxId: "mailbox-303",
          messageId: "draft-303",
          to: ["b@example.test"],
        },
      ],
      [
        "delete_mailbox_draft",
        { mailboxId: "mailbox-303", messageId: "draft-303" },
      ],
      [
        "create_mailbox_attachment_upload",
        {
          mailboxId: "mailbox-303",
          messageId: "draft-303",
          filename: "a.txt",
          mimeType: "text/plain",
          sizeBytes: 1,
        },
      ],
      [
        "add_mailbox_attachment",
        {
          mailboxId: "mailbox-303",
          messageId: "draft-303",
          filename: "a.txt",
          mimeType: "text/plain",
          sizeBytes: 1,
          storageKey: "tenant/mailbox/a.txt",
        },
      ],
      [
        "send_mailbox_draft",
        { mailboxId: "mailbox-303", messageId: "draft-303" },
      ],
      [
        "reply_mailbox_message",
        { mailboxId: "mailbox-303", messageId: "message-303", text: "reply" },
      ],
      [
        "reply_all_mailbox_message",
        {
          mailboxId: "mailbox-303",
          messageId: "message-303",
          text: "reply all",
        },
      ],
      [
        "forward_mailbox_message",
        {
          mailboxId: "mailbox-303",
          messageId: "message-303",
          to: ["b@example.test"],
        },
      ],
    ];

    try {
      for (const [name, arguments_] of cases) {
        const result = await client.client.callTool({
          name,
          arguments: {
            ...arguments_,
            idempotencyKey: `mcp-confirmation-${name}-001`,
          },
        });
        expect(result, name).toMatchObject({ isError: true });
        const content = (
          result as { content?: Array<{ type?: string; text?: string }> }
        ).content?.[0];
        expect(content?.type, name).toBe("text");
        const confirmation = JSON.parse(
          content?.type === "text" && content.text ? content.text : "{}",
        ) as { confirmationRequired?: boolean; action?: string };
        expect(confirmation, name).toMatchObject({
          confirmationRequired: true,
          action: name,
        });
        expect(confirmation, name).toHaveProperty("preview.effect");
        expect(confirmation, name).toHaveProperty("preview.parameters");
      }
      expect(cases).toHaveLength(35);
      expect(unexpectedApiCall).toBe(false);
    } finally {
      await client.transport.close();
    }
  });

  it("executes the remaining mailbox and control-plane mutations through the public API", async () => {
    const requests: Array<{
      method: string;
      path: string;
      idempotency?: string;
    }> = [];
    apiFixture = createServer(async (request, response) => {
      const path = new URL(request.url ?? "/", "http://fixture").pathname;
      if (path === "/api/v1/mcp/capabilities") {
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
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      requests.push({
        method: request.method ?? "GET",
        path,
        idempotency: Array.isArray(request.headers["idempotency-key"])
          ? request.headers["idempotency-key"][0]
          : request.headers["idempotency-key"],
      });

      let payload: unknown;
      if (path.endsWith("/filters") && request.method === "GET") {
        payload = [{ id: "filter-303", name: "Finance", isActive: true }];
      } else if (path.endsWith("/filters")) {
        payload = { id: "filter-303", name: "Finance", isActive: true };
      } else if (path.endsWith("/attachments/upload-url")) {
        payload = {
          uploadUrl: "https://upload.example.test/one-time",
          storageKey: "tenant-a/mailbox-303/draft-303/a.txt",
          expiresIn: 60,
        };
      } else if (path.endsWith("/attachments")) {
        payload = {
          id: "attachment-303",
          filename: "a.txt",
          mimeType: "text/plain",
          sizeBytes: 1,
        };
      } else if (path.includes("/reply") || path.endsWith("/forward")) {
        payload = {
          emailId: "email-303",
          message: {
            id: "message-303",
            messageId: "rfc822-303",
            threadId: "thread-303",
            folder: "SENT",
          },
        };
      } else if (path === "/api/v1/mailboxes" && request.method === "POST") {
        payload = {
          id: "mailbox-303",
          address: "box@example.test",
          displayName: null,
          quotaBytes: "2147483648",
          storeProvisionedAt: null,
        };
      } else if (path.includes("/webhooks")) {
        payload =
          request.method === "DELETE"
            ? { id: "wh-303", deleted: true }
            : {
                id: "wh-303",
                url: "https://hooks.example.test/a",
                eventTypes: ["email.delivered"],
                status: "ACTIVE",
              };
      } else if (path.includes("/templates")) {
        payload = {
          id: "tpl-303",
          name: "T",
          subject: "Subject",
          html: "<p>body</p>",
          content: null,
        };
      } else if (path.includes("/api-keys")) {
        payload = { id: 303, deleted: true };
      } else if (path.includes("/suppressions")) {
        payload = { email: "blocked@example.test", removed: true };
      } else {
        payload = { id: "mutation-303", success: true };
      }
      response
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify(payload));
    });
    const apiUrl = await listen(apiFixture);
    mcpFixture = createMcpHttpServer(apiUrl);
    const mcpUrl = await listen(mcpFixture);
    const client = await connectClient(mcpUrl, keys.writeA);
    const key = (name: string) => `mcp-positive-${name}-001`;

    const calls: Array<[string, Record<string, unknown>]> = [
      ["create_mailbox", { address: "box@example.test" }],
      ["list_mailbox_filters", { mailboxId: "mailbox-303" }],
      [
        "save_mailbox_filter",
        {
          mailboxId: "mailbox-303",
          name: "Finance",
          field: "subject",
          operator: "contains",
          value: "invoice",
          action: "archive",
        },
      ],
      [
        "create_mailbox_attachment_upload",
        {
          mailboxId: "mailbox-303",
          messageId: "draft-303",
          filename: "a.txt",
          mimeType: "text/plain",
          sizeBytes: 1,
        },
      ],
      [
        "add_mailbox_attachment",
        {
          mailboxId: "mailbox-303",
          messageId: "draft-303",
          filename: "a.txt",
          mimeType: "text/plain",
          sizeBytes: 1,
          storageKey: "tenant-a/mailbox-303/draft-303/a.txt",
        },
      ],
      [
        "reply_mailbox_message",
        { mailboxId: "mailbox-303", messageId: "message-303", text: "reply" },
      ],
      [
        "reply_all_mailbox_message",
        {
          mailboxId: "mailbox-303",
          messageId: "message-303",
          text: "reply all",
        },
      ],
      [
        "forward_mailbox_message",
        {
          mailboxId: "mailbox-303",
          messageId: "message-303",
          to: ["b@example.test"],
        },
      ],
      [
        "update_webhook",
        { webhookId: "wh-303", url: "https://hooks.example.test/a" },
      ],
      ["set_webhook_status", { webhookId: "wh-303", status: "PAUSED" }],
      ["delete_webhook", { webhookId: "wh-303" }],
      ["update_template", { templateId: "tpl-303", subject: "Updated" }],
      ["delete_template", { templateId: "tpl-303" }],
      ["delete_api_key", { keyId: 303 }],
      ["delete_suppression", { email: "blocked@example.test" }],
    ];

    try {
      for (const [name, arguments_] of calls) {
        const result = await client.client.callTool({
          name,
          arguments: {
            ...arguments_,
            confirm: true,
            idempotencyKey: key(name),
          },
        });
        expect(result, name).not.toMatchObject({ isError: true });
      }
      expect(calls).toHaveLength(15);
      expect(requests).toHaveLength(15);
      expect(
        requests
          .filter(
            (request) =>
              !(request.method === "GET" && request.path.endsWith("/filters")),
          )
          .every((request) => request.idempotency),
      ).toBe(true);
      expect(JSON.stringify(requests)).not.toContain("b@example.test");
    } finally {
      await client.transport.close();
    }
  });
});
