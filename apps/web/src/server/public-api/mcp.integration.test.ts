import { createServer, type Server } from "node:http";
import {
  ApiPermission,
  DomainStatus,
  EmailUsageType,
  MailboxFolder,
  Plan,
} from "@prisma/client";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "~/server/public-api";
import { env } from "~/env";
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
const mutableEnv = env as unknown as Record<string, unknown>;
const originalFromEmail = mutableEnv.FROM_EMAIL;
const originalMcpInternalSecret = mutableEnv.DZ23_MCP_INTERNAL_SECRET;
const integrationMcpInternalSecret =
  "integration-only-mcp-internal-secret-32-bytes-minimum";

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("fixture did not bind");
  return `http://127.0.0.1:${address.port}`;
}

async function close(server: Server | undefined) {
  if (server?.listening) {
    // Streamable HTTP transports can keep an HTTP connection open after the
    // final tool result. Force those fixture connections closed before waiting
    // for Node's server.close callback, otherwise the MCP suite can hang in
    // afterAll even though the client test itself passed.
    server.closeAllConnections?.();
    server.closeIdleConnections?.();
    await Promise.race([
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
      new Promise<void>((resolve) =>
        setTimeout(() => {
          server.closeAllConnections?.();
          server.closeIdleConnections?.();
          resolve();
        }, 5_000),
      ),
    ]);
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
    body: JSON.stringify({
      jsonrpc: "2.0",
      ...(id === undefined ? {} : { id }),
      method,
      params,
    }),
  });
  const text = await response.text();
  expect(response.status).toBeLessThan(300);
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

async function callTool(
  url: string,
  apiKey: string,
  id: number,
  name: string,
  args: Record<string, unknown> = {},
) {
  const initialized = await mcpRequest(url, apiKey, id, "initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "dz23-web-mcp-integration", version: "0.1.0" },
  });
  expect(initialized.error).toBeUndefined();
  await mcpRequest(url, apiKey, undefined, "notifications/initialized", {});
  return mcpRequest(url, apiKey, id + 100, "tools/call", {
    name,
    arguments: args,
  });
}

function parseMcpToolPayload(result: unknown): Record<string, unknown> {
  const content = (
    result as { result?: { content?: Array<{ text?: string }> } }
  ).result?.content;
  const text = content?.[0]?.text;
  if (!text) return {};
  try {
    const payload = JSON.parse(text) as Record<string, unknown>;
    if (
      payload.untrustedContent === true &&
      payload.data !== null &&
      typeof payload.data === "object" &&
      !Array.isArray(payload.data)
    ) {
      return payload.data as Record<string, unknown>;
    }
    return payload;
  } catch {
    return { raw: text };
  }
}

describeIntegration("MCP against the real DZ23 public API", () => {
  beforeEach(async () => {
    await close(mcpFixture);
    await close(apiFixture);
    mcpFixture = undefined;
    apiFixture = undefined;
    await resetDatabase();
    await resetRedis();
    // Keep the web env snapshot and the MCP client process env identical. The
    // production contract still requires a shared secret; this only makes the
    // in-process integration fixture deterministic.
    process.env.DZ23_MCP_INTERNAL_SECRET = integrationMcpInternalSecret;
    mutableEnv.DZ23_MCP_INTERNAL_SECRET = integrationMcpInternalSecret;
    // This suite verifies the MCP/API control plane. Verification-mail SMTP
    // delivery has its own integration suite and must not create external
    // egress or depend on the runner's FROM_EMAIL configuration here.
    mutableEnv.FROM_EMAIL = undefined;
  });

  afterAll(async () => {
    mutableEnv.FROM_EMAIL = originalFromEmail;
    if (originalMcpInternalSecret === undefined) {
      delete process.env.DZ23_MCP_INTERNAL_SECRET;
      delete mutableEnv.DZ23_MCP_INTERNAL_SECRET;
    } else {
      process.env.DZ23_MCP_INTERNAL_SECRET = String(originalMcpInternalSecret);
      mutableEnv.DZ23_MCP_INTERNAL_SECRET = originalMcpInternalSecret;
    }
    await close(mcpFixture);
    await close(apiFixture);
    await closeIntegrationConnections();
  });

  it("keeps two persisted API-key tenants isolated and rejects a revoked key", async () => {
    const teamA = await createTeam({
      name: "MCP API tenant A",
      apiRateLimit: 100,
      plan: Plan.BASIC,
    });
    const teamB = await createTeam({
      name: "MCP API tenant B",
      apiRateLimit: 100,
      plan: Plan.BASIC,
    });
    const domainA = await db.domain.create({
      data: {
        teamId: teamA.id,
        name: "mcp-a.example.test",
        status: DomainStatus.SUCCESS,
        publicKey: "fixture-a",
      },
    });
    await db.domain.create({
      data: {
        teamId: teamB.id,
        name: "mcp-b.example.test",
        status: DomainStatus.SUCCESS,
        publicKey: "fixture-b",
      },
    });
    const mailboxA = await db.mailbox.create({
      data: {
        teamId: teamA.id,
        address: "inbox@mcp-a.example.test",
        displayName: "Tenant A inbox",
      },
    });
    const mailboxB = await db.mailbox.create({
      data: {
        teamId: teamB.id,
        address: "inbox@mcp-b.example.test",
        displayName: "Tenant B inbox",
      },
    });
    const mailboxMessageA = await db.mailboxMessage.create({
      data: {
        mailboxId: mailboxA.id,
        teamId: teamA.id,
        messageId: "mcp-mailbox-message-a",
        threadId: "mcp-mailbox-thread-a",
        folder: MailboxFolder.INBOX,
        from: "sender@example.test",
        to: [mailboxA.address],
        cc: [],
        bcc: [],
        subject: "Tenant A mailbox message",
        text: "Tenant A mailbox body",
        searchText: "tenant a mailbox body",
      },
    });
    await db.mailboxMessage.create({
      data: {
        mailboxId: mailboxB.id,
        teamId: teamB.id,
        messageId: "mcp-mailbox-message-b",
        threadId: "mcp-mailbox-thread-b",
        folder: MailboxFolder.INBOX,
        from: "sender@example.test",
        to: [mailboxB.address],
        cc: [],
        bcc: [],
        subject: "Tenant B mailbox message",
        text: "Tenant B mailbox body",
        searchText: "tenant b mailbox body",
      },
    });
    const emailA = await db.email.create({
      data: {
        teamId: teamA.id,
        domainId: domainA.id,
        mailboxSendKey: "mcp-api-email-a",
        from: "sender@mcp-a.example.test",
        to: ["recipient@example.test"],
        replyTo: [],
        cc: [],
        bcc: [],
        subject: "MCP API tenant A",
        text: "tenant A message",
      },
    });
    const domainB = await db.domain.findFirstOrThrow({
      where: { teamId: teamB.id },
    });
    const emailB = await db.email.create({
      data: {
        teamId: teamB.id,
        domainId: domainB.id,
        mailboxSendKey: "mcp-api-email-b",
        from: "sender@mcp-b.example.test",
        to: ["recipient@example.test"],
        replyTo: [],
        cc: [],
        bcc: [],
        subject: "MCP API tenant B",
        text: "tenant B message",
      },
    });
    const keyA = await addApiKey({
      name: "mcp-a",
      permission: ApiPermission.MCP_READ,
      teamId: teamA.id,
    });
    const keyB = await addApiKey({
      name: "mcp-b",
      permission: ApiPermission.MCP_WRITE,
      teamId: teamB.id,
    });
    const revokedKey = await addApiKey({
      name: "mcp-revoked",
      permission: ApiPermission.MCP_READ,
      teamId: teamA.id,
    });
    const mcpReadKey = await addApiKey({
      name: "mcp-read-only",
      permission: ApiPermission.MCP_READ,
      teamId: teamA.id,
    });
    const mcpWriteKey = await addApiKey({
      name: "mcp-write",
      permission: ApiPermission.MCP_WRITE,
      teamId: teamA.id,
    });

    apiFixture = createServer(async (request, response) => {
      const requestUrl = new URL(request.url ?? "/", "http://127.0.0.1");
      const body =
        request.method === "GET" || request.method === "HEAD"
          ? undefined
          : await new Promise<Buffer>((resolve, reject) => {
              const chunks: Buffer[] = [];
              request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
              request.on("end", () => resolve(Buffer.concat(chunks)));
              request.on("error", reject);
            });
      const upstream = await app.fetch(
        new Request(
          `http://127.0.0.1${requestUrl.pathname}${requestUrl.search}`,
          {
            method: request.method,
            headers: new Headers(request.headers as Record<string, string>),
            body: body?.length ? new Uint8Array(body) : undefined,
          },
        ),
      );
      response.writeHead(upstream.status, Object.fromEntries(upstream.headers));
      response.end(Buffer.from(await upstream.arrayBuffer()));
    });
    const apiUrl = await listen(apiFixture);
    mcpFixture = createMcpHttpServer(apiUrl);
    const mcpUrl = await listen(mcpFixture);

    const apiKeyCreateArgs = {
      name: "generated-mcp-read",
      permission: "MCP_READ",
      confirm: true,
      idempotencyKey: "mcp-api-key-create-tenant-a-001",
    };
    const createdApiKey = await callTool(
      mcpUrl,
      mcpWriteKey,
      100,
      "create_api_key",
      apiKeyCreateArgs,
    );
    const createdApiKeyPayload = parseMcpToolPayload(createdApiKey) as {
      id?: number;
      permission?: string;
      token?: string;
      partialToken?: string;
    };
    expect(createdApiKeyPayload).toMatchObject({ permission: "MCP_READ" });
    expect(createdApiKeyPayload.token).toMatch(/^us_/);
    expect(createdApiKeyPayload.partialToken).toContain("...");
    const replayedApiKey = await callTool(
      mcpUrl,
      mcpWriteKey,
      101,
      "create_api_key",
      apiKeyCreateArgs,
    );
    expect(JSON.stringify(replayedApiKey)).toContain("NOT_UNIQUE");
    await expect(
      db.apiKey.count({
        where: { teamId: teamA.id, name: "generated-mcp-read" },
      }),
    ).resolves.toBe(1);
    const listedApiKeys = await callTool(
      mcpUrl,
      mcpReadKey,
      102,
      "list_api_keys",
    );
    const listedApiKeysText = JSON.stringify(listedApiKeys);
    expect(listedApiKeysText).toContain("generated-mcp-read");
    expect(listedApiKeysText).not.toContain(createdApiKeyPayload.token!);
    const tenantBApiKeys = await callTool(mcpUrl, keyB, 103, "list_api_keys");
    expect(JSON.stringify(tenantBApiKeys)).not.toContain("generated-mcp-read");

    const [resultA, resultB] = await Promise.all([
      callTool(mcpUrl, keyA, 1, "list_domains"),
      callTool(mcpUrl, keyB, 2, "list_domains"),
    ]);
    expect(JSON.stringify(resultA)).toContain("mcp-a.example.test");
    expect(JSON.stringify(resultA)).not.toContain("mcp-b.example.test");
    expect(JSON.stringify(resultB)).toContain("mcp-b.example.test");
    expect(JSON.stringify(resultB)).not.toContain("mcp-a.example.test");

    const domainStatusA = await callTool(mcpUrl, keyA, 4, "get_domain_status", {
      domainId: domainA.id,
    });
    const emailStatusA = await callTool(mcpUrl, keyA, 5, "get_email_status", {
      emailId: emailA.id,
    });
    const usageA = await callTool(mcpUrl, keyA, 6, "get_usage", { days: "7" });
    const emailsA = await callTool(mcpUrl, keyA, 7, "list_emails", {
      page: 1,
      limit: 20,
    });
    const domainStatusB = await callTool(mcpUrl, keyB, 8, "get_domain_status", {
      domainId: domainB.id,
    });
    const emailStatusB = await callTool(mcpUrl, keyB, 9, "get_email_status", {
      emailId: emailB.id,
    });
    const emailsB = await callTool(mcpUrl, keyB, 10, "list_emails", {
      page: 1,
      limit: 20,
    });

    expect(JSON.stringify(domainStatusA)).toContain(String(domainA.id));
    expect(JSON.stringify(domainStatusA)).toContain("mcp-a.example.test");
    expect(JSON.stringify(domainStatusA)).not.toContain("mcp-b.example.test");
    expect(JSON.stringify(emailStatusA)).toContain(emailA.id);
    expect(JSON.stringify(emailStatusA)).toContain("tenant A message");
    expect(JSON.stringify(emailStatusA)).not.toContain("tenant B message");
    expect(JSON.stringify(usageA)).toContain("totalCounts");
    expect(JSON.stringify(emailsA)).toContain(emailA.id);
    expect(JSON.stringify(emailsA)).not.toContain(emailB.id);
    expect(JSON.stringify(domainStatusB)).toContain(String(domainB.id));
    expect(JSON.stringify(domainStatusB)).toContain("mcp-b.example.test");
    expect(JSON.stringify(domainStatusB)).not.toContain("mcp-a.example.test");
    expect(JSON.stringify(emailStatusB)).toContain(emailB.id);
    expect(JSON.stringify(emailStatusB)).not.toContain("tenant A message");
    expect(JSON.stringify(emailsB)).toContain(emailB.id);
    expect(JSON.stringify(emailsB)).not.toContain(emailA.id);

    const readOnlyResult = await callTool(
      mcpUrl,
      mcpReadKey,
      11,
      "list_domains",
    );
    expect(JSON.stringify(readOnlyResult)).toContain("mcp-a.example.test");

    const createdDomainArgs = {
      name: "mcp-created.example.test",
      region: "us-east-1",
      confirm: true,
      idempotencyKey: "mcp-domain-create-tenant-a-001",
    };
    const createdDomain = await callTool(
      mcpUrl,
      mcpWriteKey,
      12,
      "create_domain",
      createdDomainArgs,
    );
    expect(JSON.stringify(createdDomain)).toContain("mcp-created.example.test");
    const createdDomainPayload = parseMcpToolPayload(createdDomain);
    const createdDomainId = Number(createdDomainPayload.id);
    expect(createdDomainId).toBeGreaterThan(0);
    const replayedDomain = await callTool(
      mcpUrl,
      mcpWriteKey,
      13,
      "create_domain",
      createdDomainArgs,
    );
    expect(JSON.stringify(replayedDomain)).toContain(
      "mcp-created.example.test",
    );
    await expect(
      db.domain.count({
        where: { teamId: teamA.id, name: "mcp-created.example.test" },
      }),
    ).resolves.toBe(1);
    const createdDomainAudit = await db.auditLog.findFirst({
      where: {
        teamId: teamA.id,
        action: "DOMAIN_CREATED",
        resourceType: "DOMAIN",
      },
    });
    expect(createdDomainAudit).toMatchObject({
      details: expect.objectContaining({
        actor: "mcp",
        operation: "create_domain",
        correlationId: expect.any(String),
      }),
    });
    expect(JSON.stringify(createdDomainAudit?.details)).not.toContain(
      integrationMcpInternalSecret,
    );
    expect(JSON.stringify(createdDomainAudit?.details)).not.toContain(
      "mcp-domain-create-tenant-a-001",
    );

    await expect(
      db.auditLog.findFirst({
        where: {
          teamId: teamA.id,
          action: "DOMAIN_CREATED",
          resourceType: "DOMAIN",
        },
      }),
    ).resolves.toMatchObject({
      details: expect.objectContaining({
        actor: "mcp",
        operation: "create_domain",
      }),
    });

    const readOnlyVerify = await callTool(
      mcpUrl,
      mcpReadKey,
      14,
      "verify_domain",
      {
        domainId: createdDomainId,
        confirm: true,
        idempotencyKey: "mcp-domain-verify-readonly-001",
      },
    );
    expect(JSON.stringify(readOnlyVerify)).toContain(
      "Tool verify_domain disabled",
    );

    const verifyArgs = {
      domainId: createdDomainId,
      confirm: true,
      idempotencyKey: "mcp-domain-verify-tenant-a-001",
    };
    const verifiedDomain = await callTool(
      mcpUrl,
      mcpWriteKey,
      15,
      "verify_domain",
      verifyArgs,
    );
    expect(JSON.stringify(verifiedDomain)).toContain(
      "Domain verification started",
    );
    const replayedVerification = await callTool(
      mcpUrl,
      mcpWriteKey,
      16,
      "verify_domain",
      verifyArgs,
    );
    expect(JSON.stringify(replayedVerification)).toContain(
      "Domain verification started",
    );
    await expect(
      db.domain.findUnique({ where: { id: createdDomainId } }),
    ).resolves.toMatchObject({ isVerifying: true });
    await expect(
      db.auditLog.findFirst({
        where: {
          teamId: teamA.id,
          action: "DOMAIN_VERIFICATION_STARTED",
          resourceId: String(createdDomainId),
        },
      }),
    ).resolves.toMatchObject({
      details: expect.objectContaining({
        actor: "mcp",
        operation: "verify_domain",
        confirmation: true,
      }),
    });

    const deleteArgs = {
      domainId: createdDomainId,
      confirm: true,
      idempotencyKey: "mcp-domain-delete-tenant-a-001",
    };
    const deletedDomain = await callTool(
      mcpUrl,
      mcpWriteKey,
      17,
      "delete_domain",
      deleteArgs,
    );
    expect(JSON.stringify(deletedDomain)).toContain(
      "Domain deleted successfully",
    );
    const replayedDeletion = await callTool(
      mcpUrl,
      mcpWriteKey,
      18,
      "delete_domain",
      deleteArgs,
    );
    expect(JSON.stringify(replayedDeletion)).toContain(
      "Domain deleted successfully",
    );
    await expect(
      db.domain.findUnique({ where: { id: createdDomainId } }),
    ).resolves.toBeNull();
    await expect(
      db.auditLog.findFirst({
        where: {
          teamId: teamA.id,
          action: "DOMAIN_DELETED",
          resourceId: String(createdDomainId),
        },
      }),
    ).resolves.toMatchObject({
      details: expect.objectContaining({
        actor: "mcp",
        operation: "delete_domain",
        confirmation: true,
      }),
    });

    const createdMailboxArgs = {
      address: "created@mcp-a.example.test",
      displayName: "Created by MCP",
      confirm: true,
      idempotencyKey: "mcp-mailbox-create-tenant-a-001",
    };
    const createdMailbox = await callTool(
      mcpUrl,
      mcpWriteKey,
      16,
      "create_mailbox",
      createdMailboxArgs,
    );
    expect(JSON.stringify(createdMailbox)).toContain(
      "created@mcp-a.example.test",
    );
    const replayedMailbox = await callTool(
      mcpUrl,
      mcpWriteKey,
      17,
      "create_mailbox",
      createdMailboxArgs,
    );
    expect(JSON.stringify(replayedMailbox)).toContain(
      "created@mcp-a.example.test",
    );
    await expect(
      db.mailbox.count({
        where: { teamId: teamA.id, address: "created@mcp-a.example.test" },
      }),
    ).resolves.toBe(1);
    await expect(
      db.auditLog.findFirst({
        where: {
          teamId: teamA.id,
          action: "MAILBOX_CREATED",
          resourceType: "Mailbox",
        },
      }),
    ).resolves.toMatchObject({
      details: expect.objectContaining({
        actor: "mcp",
        operation: "create_mailbox",
        tool: "create_mailbox",
        confirmation: true,
        provisionedInStore: expect.any(Boolean),
      }),
    });
    const teamBMailboxes = await callTool(mcpUrl, keyB, 20, "list_mailboxes");
    expect(JSON.stringify(teamBMailboxes)).not.toContain(
      "created@mcp-a.example.test",
    );

    const forwardingDestinationArgs = {
      email: "forward-mcp@example.net",
      confirm: true,
      idempotencyKey: "mcp-forward-destination-001",
    };
    const createdDestination = await callTool(
      mcpUrl,
      mcpWriteKey,
      18,
      "create_forwarding_destination",
      forwardingDestinationArgs,
    );
    const createdDestinationText = (
      createdDestination.result as { content?: Array<{ text?: string }> }
    ).content?.[0]?.text;
    const destinationId = createdDestinationText
      ? (JSON.parse(createdDestinationText) as { id?: string }).id
      : undefined;
    if (!destinationId)
      throw new Error("MCP forwarding destination id missing");
    const replayedDestination = await callTool(
      mcpUrl,
      mcpWriteKey,
      19,
      "create_forwarding_destination",
      forwardingDestinationArgs,
    );
    expect(JSON.stringify(replayedDestination)).toContain(destinationId!);
    await db.forwardingDestination.update({
      where: { id: destinationId! },
      data: { verifiedAt: new Date() },
    });

    const forwardingAliasArgs = {
      address: "alias-mcp@example.test",
      destinationIds: [destinationId!],
      confirm: true,
      idempotencyKey: "mcp-forward-alias-001",
    };
    const createdAlias = await callTool(
      mcpUrl,
      mcpWriteKey,
      20,
      "create_forwarding_alias",
      forwardingAliasArgs,
    );
    expect(JSON.stringify(createdAlias)).toContain("alias-mcp@example.test");
    const replayedAlias = await callTool(
      mcpUrl,
      mcpWriteKey,
      21,
      "create_forwarding_alias",
      forwardingAliasArgs,
    );
    expect(JSON.stringify(replayedAlias)).toContain("alias-mcp@example.test");
    await expect(
      db.alias.count({
        where: { teamId: teamA.id, address: "alias-mcp@example.test" },
      }),
    ).resolves.toBe(1);
    await expect(
      db.auditLog.findFirst({
        where: {
          teamId: teamA.id,
          action: "FORWARDING_ALIAS_CREATED",
          resourceType: "FORWARDING_ALIAS",
        },
      }),
    ).resolves.toMatchObject({
      details: expect.objectContaining({
        actor: "mcp",
        operation: "create_forwarding_alias",
        tool: "create_forwarding_alias",
        confirmation: true,
        decision: "confirmed",
      }),
    });
    const forwardingListA = await callTool(
      mcpUrl,
      keyA,
      22,
      "list_forwarding_aliases",
    );
    const forwardingListB = await callTool(
      mcpUrl,
      keyB,
      23,
      "list_forwarding_aliases",
    );
    expect(JSON.stringify(forwardingListA)).toContain("alias-mcp@example.test");
    expect(JSON.stringify(forwardingListB)).not.toContain(
      "alias-mcp@example.test",
    );

    const mxPlan = await callTool(
      mcpUrl,
      mcpWriteKey,
      26,
      "create_mx_cutover_plan",
      {
        domain: "mcp-a.example.test",
        previousMx: ["old-mx.example.test"],
        candidateMx: ["candidate-mx.example.test"],
        confirm: true,
        idempotencyKey: "mcp-mx-cutover-create-tenant-a-001",
      },
    );
    expect(JSON.stringify(mxPlan)).toContain("mcp-a.example.test");
    const mxPlansA = await callTool(
      mcpUrl,
      mcpReadKey,
      27,
      "list_mx_cutover_plans",
    );
    const mxPlansB = await callTool(mcpUrl, keyB, 28, "list_mx_cutover_plans");
    expect(JSON.stringify(mxPlansA)).toContain("mcp-a.example.test");
    expect(JSON.stringify(mxPlansB)).not.toContain("mcp-a.example.test");

    const mailboxesA = await callTool(mcpUrl, mcpReadKey, 29, "list_mailboxes");
    const mailboxLabelsA = await callTool(
      mcpUrl,
      mcpReadKey,
      30,
      "list_mailbox_labels",
      { mailboxId: mailboxA.id },
    );
    const mailboxMessagesA = await callTool(
      mcpUrl,
      mcpReadKey,
      31,
      "list_mailbox_messages",
      { mailboxId: mailboxA.id, limit: 10 },
    );
    const mailboxMessageResultA = await callTool(
      mcpUrl,
      mcpReadKey,
      32,
      "get_mailbox_message",
      { mailboxId: mailboxA.id, messageId: mailboxMessageA.id },
    );
    const mailboxesB = await callTool(mcpUrl, keyB, 33, "list_mailboxes");
    expect(JSON.stringify(mailboxesA)).toContain(mailboxA.id);
    expect(JSON.stringify(mailboxesA)).not.toContain(mailboxB.id);
    expect(JSON.stringify(mailboxLabelsA)).toContain('"text":"[]"');
    expect(JSON.stringify(mailboxMessagesA)).toContain("mcp-mailbox-message-a");
    expect(JSON.stringify(mailboxMessagesA)).not.toContain(
      "mcp-mailbox-message-b",
    );
    expect(JSON.stringify(mailboxMessageResultA)).toContain(
      "Tenant A mailbox body",
    );
    expect(JSON.stringify(mailboxesB)).toContain(mailboxB.id);
    expect(JSON.stringify(mailboxesB)).not.toContain(mailboxA.id);

    const createdMailboxLabel = await callTool(
      mcpUrl,
      mcpWriteKey,
      34,
      "create_mailbox_label",
      {
        mailboxId: mailboxA.id,
        name: "Projetos",
        color: "#abcdef",
        confirm: true,
        idempotencyKey: "mcp-mailbox-label-001",
      },
    );
    expect(JSON.stringify(createdMailboxLabel)).toContain("Projetos");
    await expect(
      db.auditLog.findFirst({
        where: {
          teamId: teamA.id,
          action: "MAILBOX_LABEL_CREATED",
          resourceType: "MailboxLabel",
        },
      }),
    ).resolves.toMatchObject({
      details: expect.objectContaining({
        actor: "mcp",
        operation: "create_mailbox_label",
        tool: "create_mailbox_label",
        confirmation: true,
        decision: "confirmed",
      }),
    });

    const readOnlyDraftMutation = await callTool(
      mcpUrl,
      mcpReadKey,
      38,
      "create_mailbox_draft",
      {
        mailboxId: mailboxA.id,
        to: ["blocked@example.test"],
        confirm: true,
        idempotencyKey: "mcp-readonly-draft-001",
      },
    );
    expect(readOnlyDraftMutation).toMatchObject({
      result: { isError: true },
    });

    const createdMailboxDraft = await callTool(
      mcpUrl,
      mcpWriteKey,
      35,
      "create_mailbox_draft",
      {
        mailboxId: mailboxA.id,
        to: ["recipient@example.test"],
        subject: "MCP draft",
        text: "Draft body",
        confirm: true,
        idempotencyKey: "mcp-mailbox-draft-create-001",
      },
    );
    const createdMailboxDraftText = (
      createdMailboxDraft.result as { content?: Array<{ text?: string }> }
    ).content?.[0]?.text;
    const createdMailboxDraftPayload = createdMailboxDraftText
      ? (JSON.parse(createdMailboxDraftText) as { id?: string })
      : {};
    if (!createdMailboxDraftPayload.id)
      throw new Error("MCP mailbox draft id missing");
    const draftId = createdMailboxDraftPayload.id!;
    const updatedMailboxDraft = await callTool(
      mcpUrl,
      mcpWriteKey,
      36,
      "update_mailbox_draft",
      {
        mailboxId: mailboxA.id,
        messageId: draftId,
        to: ["updated-recipient@example.test"],
        subject: "MCP draft updated",
        text: "Updated draft body",
        confirm: true,
        idempotencyKey: "mcp-mailbox-draft-update-001",
      },
    );
    expect(JSON.stringify(updatedMailboxDraft)).toContain("MCP draft updated");
    const deletedMailboxDraft = await callTool(
      mcpUrl,
      mcpWriteKey,
      37,
      "delete_mailbox_draft",
      {
        mailboxId: mailboxA.id,
        messageId: draftId,
        confirm: true,
        idempotencyKey: "mcp-mailbox-draft-delete-001",
      },
    );
    expect(JSON.stringify(deletedMailboxDraft)).toContain(draftId);
    await expect(
      db.mailboxMessage.findUnique({ where: { id: draftId } }),
    ).resolves.toBeNull();
    await expect(
      db.auditLog.findMany({
        where: {
          teamId: teamA.id,
          resourceId: draftId,
          action: {
            in: [
              "MAILBOX_DRAFT_CREATED",
              "MAILBOX_DRAFT_UPDATED",
              "MAILBOX_DRAFT_DELETED",
            ],
          },
        },
      }),
    ).resolves.toHaveLength(3);

    const sendDraftCreation = await callTool(
      mcpUrl,
      mcpWriteKey,
      39,
      "create_mailbox_draft",
      {
        mailboxId: mailboxA.id,
        to: ["send-recipient@example.test"],
        subject: "MCP send draft",
        text: "Send this draft",
        confirm: true,
        idempotencyKey: "mcp-mailbox-draft-send-create-001",
      },
    );
    const sendDraftText = (
      sendDraftCreation.result as { content?: Array<{ text?: string }> }
    ).content?.[0]?.text;
    const sendDraftPayload = sendDraftText
      ? (JSON.parse(sendDraftText) as { id?: string })
      : {};
    if (!sendDraftPayload.id) throw new Error("MCP sent draft id missing");
    const sentDraft = await callTool(
      mcpUrl,
      mcpWriteKey,
      40,
      "send_mailbox_draft",
      {
        mailboxId: mailboxA.id,
        messageId: sendDraftPayload.id!,
        confirm: true,
        idempotencyKey: "mcp-mailbox-draft-send-001",
      },
    );
    const sentDraftText = (
      sentDraft.result as { content?: Array<{ text?: string }> }
    ).content?.[0]?.text;
    const sentDraftPayload = sentDraftText
      ? (JSON.parse(sentDraftText) as { message?: { folder?: string } })
      : {};
    expect(sentDraftPayload.message?.folder).toBe("SENT");
    await expect(
      db.mailboxMessage.findUnique({ where: { id: sendDraftPayload.id! } }),
    ).resolves.toMatchObject({ folder: MailboxFolder.SENT, isRead: true });
    await expect(
      db.auditLog.findFirst({
        where: {
          teamId: teamA.id,
          action: "MAILBOX_DRAFT_SENT",
          resourceId: sendDraftPayload.id!,
        },
      }),
    ).resolves.toMatchObject({
      details: expect.objectContaining({
        actor: "mcp",
        operation: "send_mailbox_draft",
        tool: "send_mailbox_draft",
        confirmation: true,
      }),
    });
    await expect(
      db.auditLog.findFirst({
        where: {
          teamId: teamA.id,
          action: "MX_CUTOVER_PLAN_CREATED",
          resourceType: "MxCutoverPlan",
        },
      }),
    ).resolves.toMatchObject({
      details: expect.objectContaining({
        actor: "mcp",
        operation: "create_mx_cutover_plan",
        tool: "create_mx_cutover_plan",
        confirmation: true,
        decision: "confirmed",
      }),
    });

    const replyResult = await callTool(
      mcpUrl,
      mcpWriteKey,
      41,
      "reply_mailbox_message",
      {
        mailboxId: mailboxA.id,
        messageId: mailboxMessageA.id,
        text: "Resposta MCP",
        confirm: true,
        idempotencyKey: "mcp-mailbox-reply-001",
      },
    );
    expect(parseMcpToolPayload(replyResult)).toMatchObject({
      message: { folder: "SENT" },
    });
    const replyAllResult = await callTool(
      mcpUrl,
      mcpWriteKey,
      42,
      "reply_all_mailbox_message",
      {
        mailboxId: mailboxA.id,
        messageId: mailboxMessageA.id,
        text: "Resposta a todos MCP",
        confirm: true,
        idempotencyKey: "mcp-mailbox-reply-all-001",
      },
    );
    expect(parseMcpToolPayload(replyAllResult)).toMatchObject({
      message: { folder: "SENT" },
    });
    const forwardResult = await callTool(
      mcpUrl,
      mcpWriteKey,
      43,
      "forward_mailbox_message",
      {
        mailboxId: mailboxA.id,
        messageId: mailboxMessageA.id,
        to: ["forwarded@example.test"],
        note: "Encaminhado MCP",
        confirm: true,
        idempotencyKey: "mcp-mailbox-forward-001",
      },
    );
    expect(parseMcpToolPayload(forwardResult)).toMatchObject({
      message: { folder: "SENT" },
    });
    await expect(
      db.auditLog.findMany({
        where: {
          teamId: teamA.id,
          action: {
            in: [
              "MAILBOX_MESSAGE_REPLIED",
              "MAILBOX_MESSAGE_REPLY_ALL",
              "MAILBOX_MESSAGE_FORWARDED",
            ],
          },
        },
      }),
    ).resolves.toHaveLength(3);

    const revokeDestinationArgs = {
      destinationId: destinationId!,
      confirm: true,
      idempotencyKey: "mcp-forward-destination-revoke-001",
    };
    const revokedDestination = await callTool(
      mcpUrl,
      mcpWriteKey,
      24,
      "revoke_forwarding_destination",
      revokeDestinationArgs,
    );
    const replayedRevocation = await callTool(
      mcpUrl,
      mcpWriteKey,
      25,
      "revoke_forwarding_destination",
      revokeDestinationArgs,
    );
    expect(JSON.stringify(revokedDestination)).toContain(destinationId!);
    expect(JSON.stringify(replayedRevocation)).toContain(destinationId!);
    await expect(
      db.forwardingDestination.count({
        where: { teamId: teamA.id, id: destinationId! },
      }),
    ).resolves.toBe(0);
    await expect(
      db.auditLog.findFirst({
        where: {
          teamId: teamA.id,
          action: "FORWARDING_DESTINATION_REVOKED",
          resourceId: destinationId!,
        },
      }),
    ).resolves.toMatchObject({
      details: expect.objectContaining({
        actor: "mcp",
        operation: "revoke_forwarding_destination",
        tool: "revoke_forwarding_destination",
        confirmation: true,
        decision: "confirmed",
      }),
    });

    const tenantBMutation = await callTool(mcpUrl, keyB, 14, "create_domain", {
      ...createdDomainArgs,
      name: "mcp-cross-tenant.example.test",
      idempotencyKey: "mcp-domain-create-tenant-b-001",
    });
    expect(JSON.stringify(tenantBMutation)).toContain(
      "mcp-cross-tenant.example.test",
    );
    await expect(
      db.domain.count({
        where: { teamId: teamB.id, name: "mcp-cross-tenant.example.test" },
      }),
    ).resolves.toBe(1);
    await expect(
      db.domain.count({
        where: { teamId: teamA.id, name: "mcp-cross-tenant.example.test" },
      }),
    ).resolves.toBe(0);

    const sendArgs = {
      from: "sender@mcp-a.example.test",
      to: "recipient@example.test",
      subject: "MCP send integration",
      text: "accepted by DZ23",
      confirm: true,
      idempotencyKey: "mcp-send-tenant-a-001",
    };
    const sentEmail = await callTool(
      mcpUrl,
      mcpWriteKey,
      16,
      "send_email",
      sendArgs,
    );
    const replayedEmail = await callTool(
      mcpUrl,
      mcpWriteKey,
      17,
      "send_email",
      sendArgs,
    );
    const sentEmailText = (
      sentEmail.result as { content?: Array<{ text?: string }> }
    ).content?.[0]?.text;
    const sentEmailId = sentEmailText
      ? (JSON.parse(sentEmailText) as { emailId?: string }).emailId
      : undefined;
    const replayedEmailText = (
      replayedEmail.result as { content?: Array<{ text?: string }> }
    ).content?.[0]?.text;
    const replayedEmailId = replayedEmailText
      ? (JSON.parse(replayedEmailText) as { emailId?: string }).emailId
      : undefined;
    if (!sentEmailId)
      throw new Error(
        `MCP sent email id missing: ${JSON.stringify({
          keys: Object.keys(sentEmail),
          hasResult: Object.hasOwn(sentEmail, "result"),
          hasError: Object.hasOwn(sentEmail, "error"),
        })}`,
      );
    expect(replayedEmailId).toBe(sentEmailId);
    await expect(
      db.email.count({
        where: {
          teamId: teamA.id,
          subject: "MCP send integration",
        },
      }),
    ).resolves.toBe(1);
    await expect(
      db.mailOutbox.count({ where: { emailId: sentEmailId } }),
    ).resolves.toBe(1);
    await expect(
      db.auditLog.findFirst({
        where: {
          teamId: teamA.id,
          action: "EMAIL_SENT",
          resourceId: sentEmailId,
        },
      }),
    ).resolves.toMatchObject({
      details: expect.objectContaining({
        actor: "mcp",
        operation: "send_email",
        tool: "send_email",
        confirmation: true,
        decision: "confirmed",
      }),
    });

    const directMcpWriteSend = await fetch(`${apiUrl}/api/v1/emails`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${mcpWriteKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": "mcp-send-direct-bypass-001",
      },
      body: JSON.stringify({
        from: sendArgs.from,
        to: sendArgs.to,
        subject: sendArgs.subject,
        text: sendArgs.text,
      }),
    });
    expect(directMcpWriteSend.status).toBe(403);

    const readOnlyMutation = await callTool(
      mcpUrl,
      mcpReadKey,
      15,
      "create_domain",
      {
        ...createdDomainArgs,
        idempotencyKey: "mcp-domain-create-read-only-001",
      },
    );
    expect(JSON.stringify(readOnlyMutation)).toContain(
      "Tool create_domain disabled",
    );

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

    const revokedClientId = revokedKey.split("_")[1];
    if (!revokedClientId) {
      throw new Error("MCP revocation fixture did not expose a client id");
    }
    await db.apiKey.delete({ where: { clientId: revokedClientId! } });
    await expect(
      db.apiKey.findUnique({ where: { clientId: revokedClientId! } }),
    ).resolves.toBeNull();
    const revokedInitialization = await mcpRequest(
      mcpUrl,
      revokedKey,
      3,
      "initialize",
      {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "dz23-web-mcp-integration", version: "0.1.0" },
      },
    );
    if (revokedInitialization.result !== undefined) {
      throw new Error(
        `Revoked MCP key initialized: ${JSON.stringify({
          keys: Object.keys(revokedInitialization),
          hasResult: Object.hasOwn(revokedInitialization, "result"),
          hasError: Object.hasOwn(revokedInitialization, "error"),
        })}`,
      );
    }

    expect(domainA.teamId).toBe(teamA.id);
  });

  it("persists template, suppression, webhook and API-key MCP operations in the real control plane", async () => {
    const teamA = await createTeam({
      name: "MCP persistence tenant A",
      apiRateLimit: 100,
      plan: Plan.BASIC,
    });
    const teamB = await createTeam({
      name: "MCP persistence tenant B",
      apiRateLimit: 100,
      plan: Plan.BASIC,
    });
    const domainA = await db.domain.create({
      data: {
        teamId: teamA.id,
        name: "mcp-persistence-a.example.test",
        status: DomainStatus.SUCCESS,
        publicKey: "mcp-persistence-a-key",
      },
    });
    const domainB = await db.domain.create({
      data: {
        teamId: teamB.id,
        name: "mcp-persistence-b.example.test",
        status: DomainStatus.SUCCESS,
        publicKey: "mcp-persistence-b-key",
      },
    });
    const writeA = await addApiKey({
      name: "mcp-persistence-write-a",
      permission: ApiPermission.MCP_WRITE,
      teamId: teamA.id,
      domainId: domainA.id,
    });
    const readA = await addApiKey({
      name: "mcp-persistence-read-a",
      permission: ApiPermission.MCP_READ,
      teamId: teamA.id,
      domainId: domainA.id,
    });
    const readB = await addApiKey({
      name: "mcp-persistence-read-b",
      permission: ApiPermission.MCP_READ,
      teamId: teamB.id,
      domainId: domainB.id,
    });
    const revokeKey = await addApiKey({
      name: "mcp-persistence-revoke-me",
      permission: ApiPermission.MCP_READ,
      teamId: teamA.id,
      domainId: domainA.id,
    });
    const revokeKeyId = (
      await db.apiKey.findUniqueOrThrow({
        where: { clientId: revokeKey.split("_")[1] },
        select: { id: true },
      })
    ).id;

    apiFixture = createServer(async (request, response) => {
      const requestUrl = new URL(request.url ?? "/", "http://127.0.0.1");
      const body =
        request.method === "GET" || request.method === "HEAD"
          ? undefined
          : await new Promise<Buffer>((resolve, reject) => {
              const chunks: Buffer[] = [];
              request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
              request.on("end", () => resolve(Buffer.concat(chunks)));
              request.on("error", reject);
            });
      const upstream = await app.fetch(
        new Request(
          `http://127.0.0.1${requestUrl.pathname}${requestUrl.search}`,
          {
            method: request.method,
            headers: new Headers(request.headers as Record<string, string>),
            body: body?.length ? new Uint8Array(body) : undefined,
          },
        ),
      );
      response.writeHead(upstream.status, Object.fromEntries(upstream.headers));
      response.end(Buffer.from(await upstream.arrayBuffer()));
    });
    const apiUrl = await listen(apiFixture);
    mcpFixture = createMcpHttpServer(apiUrl);
    const mcpUrl = await listen(mcpFixture);

    const templateArgs = {
      name: "MCP persisted template",
      subject: "Initial subject",
      html: "<p>Initial</p>",
      confirm: true,
      idempotencyKey: "mcp-persistence-template-create-001",
    };
    const createdTemplate = await callTool(
      mcpUrl,
      writeA,
      501,
      "create_template",
      templateArgs,
    );
    const templatePayload = parseMcpToolPayload(createdTemplate) as {
      id?: string;
    };
    if (!templatePayload.id) {
      const createdTemplateResult = createdTemplate as {
        result?: {
          content?: Array<{ type?: string; text?: string }>;
          isError?: boolean;
        };
        error?: unknown;
      };
      throw new Error(
        `MCP template id missing: ${JSON.stringify({
          payloadKeys: Object.keys(templatePayload),
          responseKeys: Object.keys(createdTemplate),
          hasResult: Object.hasOwn(createdTemplate, "result"),
          hasError: Object.hasOwn(createdTemplate, "error"),
          isError: createdTemplateResult.result?.isError ?? false,
          contentTypes: createdTemplateResult.result?.content?.map(
            (content) => content.type,
          ),
          textLengths: createdTemplateResult.result?.content?.map(
            (content) => content.text?.length ?? 0,
          ),
        })}`,
      );
    }
    const templateId = templatePayload.id!;
    const replayedTemplate = await callTool(
      mcpUrl,
      writeA,
      502,
      "create_template",
      templateArgs,
    );
    expect(JSON.stringify(replayedTemplate)).toContain(templateId);
    const updatedTemplate = await callTool(
      mcpUrl,
      writeA,
      503,
      "update_template",
      {
        templateId,
        subject: "Updated subject",
        confirm: true,
        idempotencyKey: "mcp-persistence-template-update-001",
      },
    );
    expect(JSON.stringify(updatedTemplate)).toContain("Updated subject");
    const listedTemplatesA = await callTool(
      mcpUrl,
      readA,
      504,
      "list_templates",
    );
    const listedTemplatesB = await callTool(
      mcpUrl,
      readB,
      505,
      "list_templates",
    );
    expect(JSON.stringify(listedTemplatesA)).toContain(templateId);
    expect(JSON.stringify(listedTemplatesB)).not.toContain(templateId);
    const deletedTemplate = await callTool(
      mcpUrl,
      writeA,
      506,
      "delete_template",
      {
        templateId,
        confirm: true,
        idempotencyKey: "mcp-persistence-template-delete-001",
      },
    );
    expect(JSON.stringify(deletedTemplate)).toContain(templateId);
    await expect(
      db.template.findUnique({ where: { id: templateId } }),
    ).resolves.toBeNull();

    const suppressionArgs = {
      email: "suppressed@mcp-persistence.test",
      reason: "MANUAL",
      confirm: true,
      idempotencyKey: "mcp-persistence-suppression-create-001",
    };
    const createdSuppression = await callTool(
      mcpUrl,
      writeA,
      507,
      "create_suppression",
      suppressionArgs,
    );
    expect(JSON.stringify(createdSuppression)).toContain(
      "suppressed@mcp-persistence.test",
    );
    const suppressionListA = await callTool(
      mcpUrl,
      readA,
      508,
      "list_suppressions",
    );
    const suppressionListB = await callTool(
      mcpUrl,
      readB,
      509,
      "list_suppressions",
    );
    expect(JSON.stringify(suppressionListA)).toContain(
      "suppressed@mcp-persistence.test",
    );
    expect(JSON.stringify(suppressionListB)).not.toContain(
      "suppressed@mcp-persistence.test",
    );
    const deletedSuppression = await callTool(
      mcpUrl,
      writeA,
      510,
      "delete_suppression",
      {
        email: suppressionArgs.email,
        confirm: true,
        idempotencyKey: "mcp-persistence-suppression-delete-001",
      },
    );
    expect(parseMcpToolPayload(deletedSuppression)).toMatchObject({
      email: suppressionArgs.email,
      removed: true,
    });
    await expect(
      db.suppressionList.findFirst({
        where: { teamId: teamA.id, email: suppressionArgs.email },
      }),
    ).resolves.toBeNull();

    const webhookArgs = {
      url: "https://hooks.example.test/mcp-persistence",
      description: "MCP persistence webhook",
      eventTypes: ["email.queued"],
      domainIds: [domainA.id],
      confirm: true,
      idempotencyKey: "mcp-persistence-webhook-create-001",
    };
    const createdWebhook = await callTool(
      mcpUrl,
      writeA,
      511,
      "create_webhook",
      webhookArgs,
    );
    const webhookPayload = parseMcpToolPayload(createdWebhook) as {
      id?: string;
      secret?: string;
    };
    if (!webhookPayload.id) throw new Error("MCP webhook id missing");
    expect(webhookPayload.secret).toMatch(/^whsec_/);
    const webhookId = webhookPayload.id!;
    const listedWebhooksA = await callTool(mcpUrl, readA, 512, "list_webhooks");
    const listedWebhooksB = await callTool(mcpUrl, readB, 513, "list_webhooks");
    expect(JSON.stringify(listedWebhooksA)).toContain(webhookId);
    expect(JSON.stringify(listedWebhooksA)).not.toContain(
      webhookPayload.secret!,
    );
    expect(JSON.stringify(listedWebhooksB)).not.toContain(webhookId);
    const inspectedWebhookA = await callTool(
      mcpUrl,
      readA,
      513,
      "get_webhook",
      {
        webhookId,
      },
    );
    const inspectedWebhookB = await callTool(
      mcpUrl,
      readB,
      514,
      "get_webhook",
      {
        webhookId,
      },
    );
    expect(JSON.stringify(inspectedWebhookA)).toContain(webhookId);
    expect(JSON.stringify(inspectedWebhookA)).not.toContain(
      webhookPayload.secret!,
    );
    expect(JSON.stringify(inspectedWebhookB)).not.toContain(webhookId);
    const updatedWebhook = await callTool(
      mcpUrl,
      writeA,
      515,
      "update_webhook",
      {
        webhookId,
        description: "MCP persistence webhook updated",
        confirm: true,
        idempotencyKey: "mcp-persistence-webhook-update-001",
      },
    );
    expect(JSON.stringify(updatedWebhook)).toContain(
      "MCP persistence webhook updated",
    );
    expect(JSON.stringify(updatedWebhook)).not.toContain(
      webhookPayload.secret!,
    );
    const pausedWebhook = await callTool(
      mcpUrl,
      writeA,
      516,
      "set_webhook_status",
      {
        webhookId,
        status: "PAUSED",
        confirm: true,
        idempotencyKey: "mcp-persistence-webhook-status-001",
      },
    );
    expect(JSON.stringify(pausedWebhook)).toContain("PAUSED");
    const deletedWebhook = await callTool(
      mcpUrl,
      writeA,
      516,
      "delete_webhook",
      {
        webhookId,
        confirm: true,
        idempotencyKey: "mcp-persistence-webhook-delete-001",
      },
    );
    expect(parseMcpToolPayload(deletedWebhook)).toMatchObject({
      id: webhookId,
      deleted: true,
    });
    await expect(
      db.webhook.findUnique({ where: { id: webhookId } }),
    ).resolves.toBeNull();

    const revokedKey = await callTool(mcpUrl, writeA, 517, "delete_api_key", {
      keyId: revokeKeyId,
      confirm: true,
      idempotencyKey: "mcp-persistence-api-key-delete-001",
    });
    expect(JSON.stringify(revokedKey)).toContain(String(revokeKeyId));
    await expect(
      db.apiKey.findUnique({ where: { id: revokeKeyId } }),
    ).resolves.toBeNull();

    const auditRows = await db.auditLog.findMany({
      where: {
        teamId: teamA.id,
        action: {
          in: [
            "TEMPLATE_CREATED",
            "TEMPLATE_UPDATED",
            "TEMPLATE_DELETED",
            "SUPPRESSION_CREATED",
            "SUPPRESSION_DELETED",
            "WEBHOOK_CREATED",
            "WEBHOOK_UPDATED",
            "WEBHOOK_STATUS_CHANGED",
            "WEBHOOK_DELETED",
            "API_KEY_DELETED",
          ],
        },
      },
    });
    expect(auditRows.length).toBeGreaterThanOrEqual(10);
    for (const row of auditRows) {
      expect(row.details).toMatchObject({ actor: "mcp" });
      expect(JSON.stringify(row.details)).not.toContain(
        integrationMcpInternalSecret,
      );
      expect(JSON.stringify(row.details)).not.toContain(webhookPayload.secret!);
    }
  });

  it("applies the public daily send quota to MCP send_email", async () => {
    const team = await createTeam({
      name: "MCP quota team",
      apiRateLimit: 100,
      dailyEmailLimit: 1,
      plan: Plan.BASIC,
    });
    const domain = await db.domain.create({
      data: {
        teamId: team.id,
        name: "mcp-quota.example.test",
        status: DomainStatus.SUCCESS,
        publicKey: "mcp-quota-key",
      },
    });
    await db.dailyEmailUsage.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        date: new Date().toISOString().slice(0, 10),
        type: EmailUsageType.TRANSACTIONAL,
        sent: 1,
      },
    });
    const mcpWriteKey = await addApiKey({
      name: "mcp-quota-write",
      permission: ApiPermission.MCP_WRITE,
      teamId: team.id,
    });

    apiFixture = createServer(async (request, response) => {
      const requestUrl = new URL(request.url ?? "/", "http://127.0.0.1");
      const body =
        request.method === "GET" || request.method === "HEAD"
          ? undefined
          : await new Promise<Buffer>((resolve, reject) => {
              const chunks: Buffer[] = [];
              request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
              request.on("end", () => resolve(Buffer.concat(chunks)));
              request.on("error", reject);
            });
      const upstream = await app.fetch(
        new Request(
          `http://127.0.0.1${requestUrl.pathname}${requestUrl.search}`,
          {
            method: request.method,
            headers: new Headers(request.headers as Record<string, string>),
            body: body?.length ? new Uint8Array(body) : undefined,
          },
        ),
      );
      response.writeHead(upstream.status, Object.fromEntries(upstream.headers));
      response.end(Buffer.from(await upstream.arrayBuffer()));
    });
    const apiUrl = await listen(apiFixture);
    mcpFixture = createMcpHttpServer(apiUrl);
    const mcpUrl = await listen(mcpFixture);

    const result = await callTool(mcpUrl, mcpWriteKey, 1, "send_email", {
      from: "sender@mcp-quota.example.test",
      to: "recipient@example.test",
      subject: "MCP quota rejected",
      text: "quota reached",
      confirm: true,
      idempotencyKey: "mcp-quota-send-rejected-001",
    });
    expect(JSON.stringify(result)).not.toContain("isError");

    const resultText = (result.result as { content?: Array<{ text?: string }> })
      .content?.[0]?.text;
    const emailId = resultText
      ? (JSON.parse(resultText) as { emailId?: string }).emailId
      : undefined;
    if (!emailId)
      throw new Error(
        `MCP API-key send email id missing: ${JSON.stringify({
          keys: Object.keys(result),
          hasResult: Object.hasOwn(result, "result"),
          hasError: Object.hasOwn(result, "error"),
        })}`,
      );

    let email = await db.email.findUnique({
      where: { id: emailId },
    });
    for (let attempt = 0; attempt < 40; attempt += 1) {
      if (email?.latestStatus === "FAILED") break;
      await new Promise((resolve) => setTimeout(resolve, 100));
      email = await db.email.findUnique({
        where: { id: emailId },
      });
    }
    expect(email?.latestStatus).toBe("FAILED");
    await expect(
      db.emailEvent.findFirst({
        where: {
          emailId,
          status: "FAILED",
        },
      }),
    ).resolves.toMatchObject({
      data: expect.objectContaining({ reason: "EMAIL_DAILY_LIMIT_REACHED" }),
    });

    await expect(
      db.email.count({
        where: { teamId: team.id, subject: { startsWith: "MCP quota" } },
      }),
    ).resolves.toBe(1);
  });

  it("applies the public daily send quota to MCP send_mailbox_draft", async () => {
    const team = await createTeam({
      name: "MCP mailbox quota team",
      apiRateLimit: 100,
      dailyEmailLimit: 1,
      plan: Plan.BASIC,
    });
    const domain = await db.domain.create({
      data: {
        teamId: team.id,
        name: "mcp-mailbox-quota.example.test",
        status: DomainStatus.SUCCESS,
        publicKey: "mcp-mailbox-quota-key",
      },
    });
    const mailbox = await db.mailbox.create({
      data: {
        teamId: team.id,
        address: "sender@mcp-mailbox-quota.example.test",
        storeAccountId: "mcp-mailbox-quota-account",
        storeCredentialCiphertext: "mcp-mailbox-quota-credential",
      },
    });
    await db.dailyEmailUsage.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        date: new Date().toISOString().slice(0, 10),
        type: EmailUsageType.TRANSACTIONAL,
        sent: 1,
      },
    });
    const mcpWriteKey = await addApiKey({
      name: "mcp-mailbox-quota-write",
      permission: ApiPermission.MCP_WRITE,
      teamId: team.id,
    });

    apiFixture = createServer(async (request, response) => {
      const requestUrl = new URL(request.url ?? "/", "http://127.0.0.1");
      const body =
        request.method === "GET" || request.method === "HEAD"
          ? undefined
          : await new Promise<Buffer>((resolve, reject) => {
              const chunks: Buffer[] = [];
              request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
              request.on("end", () => resolve(Buffer.concat(chunks)));
              request.on("error", reject);
            });
      const upstream = await app.fetch(
        new Request(
          `http://127.0.0.1${requestUrl.pathname}${requestUrl.search}`,
          {
            method: request.method,
            headers: new Headers(request.headers as Record<string, string>),
            body: body?.length ? new Uint8Array(body) : undefined,
          },
        ),
      );
      response.writeHead(upstream.status, Object.fromEntries(upstream.headers));
      response.end(Buffer.from(await upstream.arrayBuffer()));
    });
    const apiUrl = await listen(apiFixture);
    mcpFixture = createMcpHttpServer(apiUrl);
    const mcpUrl = await listen(mcpFixture);

    const created = await callTool(
      mcpUrl,
      mcpWriteKey,
      1,
      "create_mailbox_draft",
      {
        mailboxId: mailbox.id,
        to: ["recipient@example.test"],
        subject: "MCP mailbox quota rejected",
        text: "quota reached",
        confirm: true,
        idempotencyKey: "mcp-mailbox-quota-draft-001",
      },
    );
    const createdText = (
      created.result as { content?: Array<{ text?: string }> }
    ).content?.[0]?.text;
    const draftId = createdText
      ? (JSON.parse(createdText) as { id?: string }).id
      : undefined;
    expect(draftId, JSON.stringify(created)).toBeTruthy();

    const result = await callTool(
      mcpUrl,
      mcpWriteKey,
      2,
      "send_mailbox_draft",
      {
        mailboxId: mailbox.id,
        messageId: draftId,
        confirm: true,
        idempotencyKey: "mcp-mailbox-quota-send-001",
      },
    );
    expect(JSON.stringify(result)).not.toContain("isError");

    let email = await db.email.findFirst({
      where: { teamId: team.id, mailboxSendKey: `draft:${draftId}` },
    });
    for (let attempt = 0; attempt < 40; attempt += 1) {
      if (email?.latestStatus === "FAILED") break;
      await new Promise((resolve) => setTimeout(resolve, 100));
      email = await db.email.findFirst({
        where: { teamId: team.id, mailboxSendKey: `draft:${draftId}` },
      });
    }
    expect(email?.latestStatus).toBe("FAILED");
    await expect(
      db.emailEvent.findFirst({
        where: { emailId: email?.id, status: "FAILED" },
      }),
    ).resolves.toMatchObject({
      data: expect.objectContaining({ reason: "EMAIL_DAILY_LIMIT_REACHED" }),
    });
  });

  it("applies the public daily send quota to MCP forward_mailbox_message", async () => {
    const team = await createTeam({
      name: "MCP forward quota team",
      apiRateLimit: 100,
      dailyEmailLimit: 1,
      plan: Plan.BASIC,
    });
    const domain = await db.domain.create({
      data: {
        teamId: team.id,
        name: "mcp-forward-quota.example.test",
        status: DomainStatus.SUCCESS,
        publicKey: "mcp-forward-quota-key",
      },
    });
    const mailbox = await db.mailbox.create({
      data: {
        teamId: team.id,
        address: "sender@mcp-forward-quota.example.test",
        storeAccountId: "mcp-forward-quota-account",
        storeCredentialCiphertext: "mcp-forward-quota-credential",
      },
    });
    const message = await db.mailboxMessage.create({
      data: {
        mailboxId: mailbox.id,
        teamId: team.id,
        messageId: "mcp-forward-quota-message",
        threadId: "mcp-forward-quota-thread",
        folder: MailboxFolder.INBOX,
        from: "origin@example.test",
        to: [mailbox.address],
        cc: [],
        bcc: [],
        subject: "MCP forward quota source",
        text: "forward quota source body",
        searchText: "mcp forward quota source body",
      },
    });
    await db.dailyEmailUsage.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        date: new Date().toISOString().slice(0, 10),
        type: EmailUsageType.TRANSACTIONAL,
        sent: 1,
      },
    });
    const mcpWriteKey = await addApiKey({
      name: "mcp-forward-quota-write",
      permission: ApiPermission.MCP_WRITE,
      teamId: team.id,
    });

    apiFixture = createServer(async (request, response) => {
      const requestUrl = new URL(request.url ?? "/", "http://127.0.0.1");
      const body =
        request.method === "GET" || request.method === "HEAD"
          ? undefined
          : await new Promise<Buffer>((resolve, reject) => {
              const chunks: Buffer[] = [];
              request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
              request.on("end", () => resolve(Buffer.concat(chunks)));
              request.on("error", reject);
            });
      const upstream = await app.fetch(
        new Request(
          `http://127.0.0.1${requestUrl.pathname}${requestUrl.search}`,
          {
            method: request.method,
            headers: new Headers(request.headers as Record<string, string>),
            body: body?.length ? new Uint8Array(body) : undefined,
          },
        ),
      );
      response.writeHead(upstream.status, Object.fromEntries(upstream.headers));
      response.end(Buffer.from(await upstream.arrayBuffer()));
    });
    const apiUrl = await listen(apiFixture);
    mcpFixture = createMcpHttpServer(apiUrl);
    const mcpUrl = await listen(mcpFixture);

    const result = await callTool(
      mcpUrl,
      mcpWriteKey,
      1,
      "forward_mailbox_message",
      {
        mailboxId: mailbox.id,
        messageId: message.id,
        to: ["forwarded@example.test"],
        note: "quota reached",
        confirm: true,
        idempotencyKey: "mcp-forward-quota-forward-001",
      },
    );
    expect(JSON.stringify(result)).not.toContain("isError");

    let email = await db.email.findFirst({
      where: {
        teamId: team.id,
        mailboxSendKey: `forward:${message.id}:forwarded@example.test:quota reached`,
      },
    });
    for (let attempt = 0; attempt < 40; attempt += 1) {
      if (email?.latestStatus === "FAILED") break;
      await new Promise((resolve) => setTimeout(resolve, 100));
      email = await db.email.findFirst({
        where: {
          teamId: team.id,
          mailboxSendKey: `forward:${message.id}:forwarded@example.test:quota reached`,
        },
      });
    }
    expect(email?.latestStatus).toBe("FAILED");
    await expect(
      db.emailEvent.findFirst({
        where: { emailId: email?.id, status: "FAILED" },
      }),
    ).resolves.toMatchObject({
      data: expect.objectContaining({ reason: "EMAIL_DAILY_LIMIT_REACHED" }),
    });
  });

  it("enforces the public daily send quota across concurrent MCP calls", async () => {
    const team = await createTeam({
      name: "MCP concurrent quota team",
      apiRateLimit: 100,
      dailyEmailLimit: 1,
      plan: Plan.BASIC,
    });
    const domain = await db.domain.create({
      data: {
        teamId: team.id,
        name: "mcp-concurrent-quota.example.test",
        status: DomainStatus.SUCCESS,
        publicKey: "mcp-concurrent-quota-key",
      },
    });
    await db.dailyEmailUsage.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        date: new Date().toISOString().slice(0, 10),
        type: EmailUsageType.TRANSACTIONAL,
        sent: 1,
      },
    });
    const mcpWriteKey = await addApiKey({
      name: "mcp-concurrent-quota-write",
      permission: ApiPermission.MCP_WRITE,
      teamId: team.id,
    });

    apiFixture = createServer(async (request, response) => {
      const requestUrl = new URL(request.url ?? "/", "http://127.0.0.1");
      const body =
        request.method === "GET" || request.method === "HEAD"
          ? undefined
          : await new Promise<Buffer>((resolve, reject) => {
              const chunks: Buffer[] = [];
              request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
              request.on("end", () => resolve(Buffer.concat(chunks)));
              request.on("error", reject);
            });
      const upstream = await app.fetch(
        new Request(
          `http://127.0.0.1${requestUrl.pathname}${requestUrl.search}`,
          {
            method: request.method,
            headers: new Headers(request.headers as Record<string, string>),
            body: body?.length ? new Uint8Array(body) : undefined,
          },
        ),
      );
      response.writeHead(upstream.status, Object.fromEntries(upstream.headers));
      response.end(Buffer.from(await upstream.arrayBuffer()));
    });
    const apiUrl = await listen(apiFixture);
    mcpFixture = createMcpHttpServer(apiUrl);
    const mcpUrl = await listen(mcpFixture);

    const results = await Promise.all(
      ["one", "two"].map((suffix, index) =>
        callTool(mcpUrl, mcpWriteKey, index + 1, "send_email", {
          from: "sender@mcp-concurrent-quota.example.test",
          to: [`recipient-${suffix}@example.test`],
          subject: `MCP concurrent quota ${suffix}`,
          text: "quota already exhausted",
          confirm: true,
          idempotencyKey: `mcp-concurrent-quota-${suffix}-001`,
        }),
      ),
    );
    expect(results).toHaveLength(2);

    const emails = await db.email.findMany({
      where: {
        teamId: team.id,
        subject: { startsWith: "MCP concurrent quota" },
      },
      select: { id: true, latestStatus: true },
    });
    for (let attempt = 0; attempt < 40; attempt += 1) {
      if (
        emails.length > 0 &&
        emails.every((email) => email.latestStatus === "FAILED")
      )
        break;
      await new Promise((resolve) => setTimeout(resolve, 100));
      emails.splice(
        0,
        emails.length,
        ...(await db.email.findMany({
          where: {
            teamId: team.id,
            subject: { startsWith: "MCP concurrent quota" },
          },
          select: { id: true, latestStatus: true },
        })),
      );
    }
    expect(emails.length).toBeGreaterThan(0);
    expect(emails.length).toBeLessThanOrEqual(2);
    expect(emails.every((email) => email.latestStatus === "FAILED")).toBe(true);
    await expect(
      db.emailEvent.count({
        where: {
          emailId: { in: emails.map((email) => email.id) },
          status: "FAILED",
          data: { path: ["reason"], equals: "EMAIL_DAILY_LIMIT_REACHED" },
        },
      }),
    ).resolves.toBe(emails.length);
    await expect(
      db.dailyEmailUsage.findUniqueOrThrow({
        where: {
          teamId_domainId_date_type: {
            teamId: team.id,
            domainId: domain.id,
            date: new Date().toISOString().slice(0, 10),
            type: EmailUsageType.TRANSACTIONAL,
          },
        },
      }),
    ).resolves.toMatchObject({ sent: 1 });
  });

  it("serves the official Streamable HTTP client against the real public API", async () => {
    const team = await createTeam({
      name: "MCP official client team",
      apiRateLimit: 100,
      plan: Plan.BASIC,
    });
    await db.domain.create({
      data: {
        teamId: team.id,
        name: "mcp-official-client.example.test",
        status: DomainStatus.SUCCESS,
        publicKey: "mcp-official-client-key",
      },
    });
    const mcpReadKey = await addApiKey({
      name: "mcp-official-client-read",
      permission: ApiPermission.MCP_READ,
      teamId: team.id,
    });

    apiFixture = createServer(async (request, response) => {
      const requestUrl = new URL(request.url ?? "/", "http://127.0.0.1");
      const body =
        request.method === "GET" || request.method === "HEAD"
          ? undefined
          : await new Promise<Buffer>((resolve, reject) => {
              const chunks: Buffer[] = [];
              request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
              request.on("end", () => resolve(Buffer.concat(chunks)));
              request.on("error", reject);
            });
      const upstream = await app.fetch(
        new Request(
          `http://127.0.0.1${requestUrl.pathname}${requestUrl.search}`,
          {
            method: request.method,
            headers: new Headers(request.headers as Record<string, string>),
            body: body?.length ? new Uint8Array(body) : undefined,
          },
        ),
      );
      response.writeHead(upstream.status, Object.fromEntries(upstream.headers));
      response.end(Buffer.from(await upstream.arrayBuffer()));
    });
    const apiUrl = await listen(apiFixture);
    mcpFixture = createMcpHttpServer(apiUrl);
    const mcpUrl = await listen(mcpFixture);
    const client = new Client({
      name: "dz23-external-consumer-proof",
      version: "1.0.0",
    });
    const transport = new StreamableHTTPClientTransport(
      new URL(`${mcpUrl}/mcp`),
      { requestInit: { headers: { Authorization: `Bearer ${mcpReadKey}` } } },
    );

    try {
      await client.connect(transport);
      const listedTools = await client.listTools();
      expect(
        listedTools.tools.some((tool) => tool.name === "list_domains"),
      ).toBe(true);
      const result = await client.callTool({
        name: "list_domains",
        arguments: {},
      });
      expect(JSON.stringify(result)).toContain(
        "mcp-official-client.example.test",
      );
      expect(JSON.stringify(result)).not.toContain(`"teamId":${team.id}`);
    } finally {
      await transport.close();
    }
  });

  it("serves an official client write against the real public API", async () => {
    const team = await createTeam({
      name: "MCP official write client team",
      apiRateLimit: 100,
      plan: Plan.BASIC,
    });
    await db.domain.create({
      data: {
        teamId: team.id,
        name: "mcp-official-write.example.test",
        status: DomainStatus.SUCCESS,
        publicKey: "mcp-official-write-key",
      },
    });
    const mcpWriteKey = await addApiKey({
      name: "mcp-official-client-write",
      permission: ApiPermission.MCP_WRITE,
      teamId: team.id,
    });

    apiFixture = createServer(async (request, response) => {
      const requestUrl = new URL(request.url ?? "/", "http://127.0.0.1");
      const body =
        request.method === "GET" || request.method === "HEAD"
          ? undefined
          : await new Promise<Buffer>((resolve, reject) => {
              const chunks: Buffer[] = [];
              request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
              request.on("end", () => resolve(Buffer.concat(chunks)));
              request.on("error", reject);
            });
      const upstream = await app.fetch(
        new Request(
          `http://127.0.0.1${requestUrl.pathname}${requestUrl.search}`,
          {
            method: request.method,
            headers: new Headers(request.headers as Record<string, string>),
            body: body?.length ? new Uint8Array(body) : undefined,
          },
        ),
      );
      response.writeHead(upstream.status, Object.fromEntries(upstream.headers));
      response.end(Buffer.from(await upstream.arrayBuffer()));
    });
    const apiUrl = await listen(apiFixture);
    mcpFixture = createMcpHttpServer(apiUrl);
    const mcpUrl = await listen(mcpFixture);
    const client = new Client({
      name: "dz23-external-write-consumer-proof",
      version: "1.0.0",
    });
    const transport = new StreamableHTTPClientTransport(
      new URL(`${mcpUrl}/mcp`),
      { requestInit: { headers: { Authorization: `Bearer ${mcpWriteKey}` } } },
    );
    const subject = "MCP official client write integration";

    try {
      await client.connect(transport);
      const result = await client.callTool({
        name: "send_email",
        arguments: {
          from: "sender@mcp-official-write.example.test",
          to: "recipient@example.test",
          subject,
          text: "accepted by the official MCP client",
          confirm: true,
          idempotencyKey: "mcp-official-client-write-001",
        },
      });
      const resultText = (result.content as Array<{ text?: string }>)[0]?.text;
      const emailId = resultText
        ? (JSON.parse(resultText) as { emailId?: string }).emailId
        : undefined;
      expect(emailId, JSON.stringify(result)).toBeTruthy();
      await expect(
        db.email.findFirst({
          where: { id: emailId, teamId: team.id, subject },
        }),
      ).resolves.toMatchObject({
        id: emailId,
        teamId: team.id,
        subject,
      });
    } finally {
      await transport.close();
    }
  });
});
