import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnsendApiError } from "~/server/public-api/api-error";
import { env } from "~/env";

const {
  mockGetTeamFromToken,
  mockHasModuleEntitlement,
  mockIsSelfHosted,
  mockRedis,
} = vi.hoisted(() => ({
  mockGetTeamFromToken: vi.fn(),
  mockHasModuleEntitlement: vi.fn(),
  mockIsSelfHosted: vi.fn(() => false),
  mockRedis: {
    incr: vi.fn(),
    expire: vi.fn(),
    ttl: vi.fn(),
    set: vi.fn(),
  },
}));

vi.mock("~/server/public-api/auth", () => ({
  getTeamFromToken: mockGetTeamFromToken,
}));

vi.mock("~/server/redis", () => ({
  getRedis: () => mockRedis,
  redisKey: (key: string) => key,
}));

vi.mock("~/utils/common", () => ({
  isSelfHosted: mockIsSelfHosted,
}));

vi.mock("~/server/billing/module-entitlements", () => ({
  hasModuleEntitlement: mockHasModuleEntitlement,
}));

import { getApp } from "~/server/public-api/hono";

describe("public API Hono middleware", () => {
  beforeEach(() => {
    mockGetTeamFromToken.mockReset();
    mockHasModuleEntitlement.mockReset();
    mockHasModuleEntitlement.mockResolvedValue(true);
    mockIsSelfHosted.mockReturnValue(false);
    mockRedis.incr.mockReset();
    mockRedis.expire.mockReset();
    mockRedis.ttl.mockReset();
    mockRedis.set.mockReset();
    mockRedis.set.mockResolvedValue("OK");
  });

  it("publishes a DZ23SEND OpenAPI 3.1 contract with the send route", async () => {
    const app = getApp();
    const response = await app.request("http://localhost/api/v1/doc");

    expect(response.status).toBe(200);
    const document = await response.json();
    expect(document).toMatchObject({
      openapi: "3.1.0",
      info: { title: "DZ23SEND API" },
    });
  });

  it("applies auth and rate limit headers", async () => {
    mockGetTeamFromToken.mockResolvedValue({
      id: 1,
      apiRateLimit: 2,
      apiKeyId: 11,
      apiKey: { domainId: null },
    });
    mockRedis.incr.mockResolvedValue(1);
    mockRedis.expire.mockResolvedValue(1);
    mockRedis.ttl.mockResolvedValue(1);

    const app = getApp();
    app.get("/v1/ping", (c) => c.json({ ok: true }));

    const response = await app.request("http://localhost/api/v1/ping", {
      headers: {
        Authorization: "Bearer test-key",
      },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("X-RateLimit-Limit")).toBe("2");
    expect(response.headers.get("X-RateLimit-Remaining")).toBe("1");
  });

  it("returns 429 when limit is exceeded", async () => {
    mockGetTeamFromToken.mockResolvedValue({
      id: 1,
      apiRateLimit: 2,
      apiKeyId: 11,
      apiKey: { domainId: null },
    });
    mockRedis.incr.mockResolvedValue(3);
    mockRedis.ttl.mockResolvedValue(1);

    const app = getApp();
    app.get("/v1/ping", (c) => c.json({ ok: true }));

    const response = await app.request("http://localhost/api/v1/ping", {
      headers: {
        Authorization: "Bearer test-key",
      },
    });

    expect(response.status).toBe(429);
    const body = await response.json();
    expect(body).toMatchObject({
      error: {
        code: "RATE_LIMITED",
      },
    });
  });

  it("keeps the tenant rate limit enabled in self-hosted mode", async () => {
    mockIsSelfHosted.mockReturnValue(true);
    mockGetTeamFromToken.mockResolvedValue({
      id: 1,
      apiRateLimit: 2,
      apiKeyId: 11,
      apiKey: { domainId: null },
    });
    mockRedis.incr.mockResolvedValue(3);
    mockRedis.ttl.mockResolvedValue(1);

    const app = getApp();
    app.get("/v1/ping", (c) => c.json({ ok: true }));

    const response = await app.request("http://localhost/api/v1/ping", {
      headers: { Authorization: "Bearer self-hosted-key" },
    });

    expect(response.status).toBe(429);
    expect(mockRedis.incr).toHaveBeenCalledWith("rl:1");
  });

  it("applies the tenant rate limit to MCP read calls", async () => {
    mockGetTeamFromToken.mockResolvedValue({
      id: 1,
      apiRateLimit: 1,
      apiKeyId: 11,
      apiKey: { domainId: null, permission: "MCP_READ" },
    });
    mockRedis.incr.mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    mockRedis.expire.mockResolvedValue(1);
    mockRedis.ttl.mockResolvedValue(1);

    const app = getApp();
    app.get("/v1/domains", (c) => c.json({ ok: true }));
    const headers = { Authorization: "Bearer mcp-read-key" };

    const first = await app.request("http://localhost/api/v1/domains", {
      headers,
    });
    const second = await app.request("http://localhost/api/v1/domains", {
      headers,
    });

    expect(first.status).toBe(200);
    expect(first.headers.get("X-RateLimit-Limit")).toBe("1");
    expect(second.status).toBe(429);
    expect(second.headers.get("Retry-After")).toBe("1");
  });

  it("disables MCP Send without disabling the normal API path", async () => {
    const originalSendEnabled = env.DZ23_MODULE_SEND_ENABLED;
    (env as { DZ23_MODULE_SEND_ENABLED: boolean }).DZ23_MODULE_SEND_ENABLED =
      false;
    try {
      mockGetTeamFromToken.mockResolvedValue({
        id: 1,
        apiRateLimit: 100,
        apiKeyId: 11,
        apiKey: { domainId: null, permission: "MCP_READ" },
      });
      mockRedis.incr.mockResolvedValue(1);
      mockRedis.expire.mockResolvedValue(1);
      mockRedis.ttl.mockResolvedValue(1);

      const app = getApp();
      const reached = vi.fn();
      app.get("/v1/domains", (c) => (reached(), c.json({ ok: true })));

      const mcpResponse = await app.request("http://localhost/api/v1/domains", {
        headers: { Authorization: "Bearer mcp-read-key" },
      });
      expect(mcpResponse.status).toBe(503);
      expect(reached).not.toHaveBeenCalled();

      mockGetTeamFromToken.mockResolvedValue({
        id: 1,
        apiRateLimit: 100,
        apiKeyId: 12,
        apiKey: { domainId: null, permission: "FULL" },
      });
      const apiResponse = await app.request("http://localhost/api/v1/domains", {
        headers: { Authorization: "Bearer normal-api-key" },
      });
      expect(apiResponse.status).toBe(200);
      expect(reached).toHaveBeenCalledTimes(1);
    } finally {
      (env as { DZ23_MODULE_SEND_ENABLED: boolean }).DZ23_MODULE_SEND_ENABLED =
        originalSendEnabled;
    }
  });

  it("fails closed for every disabled MCP module while keeping API access", async () => {
    const moduleCases = [
      {
        envKey: "DZ23_MODULE_SEND_ENABLED",
        path: "/v1/domains",
      },
      {
        envKey: "DZ23_MODULE_FORWARD_ENABLED",
        path: "/v1/forwarding/destinations",
      },
      {
        envKey: "DZ23_MODULE_MAILBOX_ENABLED",
        path: "/v1/mailboxes",
      },
    ] as const;
    const originals = Object.fromEntries(
      moduleCases.map(({ envKey }) => [envKey, env[envKey]]),
    ) as Record<(typeof moduleCases)[number]["envKey"], boolean>;

    try {
      const app = getApp();
      const reached = vi.fn();
      for (const { path } of moduleCases) {
        app.get(path, (c) => (reached(path), c.json({ ok: true })));
      }

      for (const { envKey, path } of moduleCases) {
        (env as unknown as Record<string, boolean>)[envKey] = false;
        mockGetTeamFromToken.mockResolvedValue({
          id: 1,
          apiRateLimit: 100,
          apiKeyId: 11,
          apiKey: { domainId: null, permission: "MCP_READ" },
        });
        mockRedis.incr.mockResolvedValue(1);
        mockRedis.expire.mockResolvedValue(1);
        mockRedis.ttl.mockResolvedValue(1);

        const mcpResponse = await app.request(`http://localhost/api${path}`, {
          headers: { Authorization: "Bearer mcp-read-key" },
        });
        expect(mcpResponse.status).toBe(503);
        expect(reached).not.toHaveBeenCalledWith(path);

        mockGetTeamFromToken.mockResolvedValue({
          id: 1,
          apiRateLimit: 100,
          apiKeyId: 12,
          apiKey: { domainId: null, permission: "FULL" },
        });
        const apiResponse = await app.request(`http://localhost/api${path}`, {
          headers: { Authorization: "Bearer normal-api-key" },
        });
        expect(apiResponse.status).toBe(200);
        expect(reached).toHaveBeenCalledWith(path);
      }
    } finally {
      for (const { envKey } of moduleCases) {
        (env as unknown as Record<string, boolean>)[envKey] = originals[envKey];
      }
    }
  });

  it("denies MCP routes when the tenant lacks the product entitlement", async () => {
    mockHasModuleEntitlement.mockResolvedValue(false);
    mockGetTeamFromToken.mockResolvedValue({
      id: 42,
      apiRateLimit: 100,
      apiKeyId: 11,
      apiKey: { domainId: null, permission: "MCP_WRITE" },
    });
    mockRedis.incr.mockResolvedValue(1);
    mockRedis.expire.mockResolvedValue(1);
    mockRedis.ttl.mockResolvedValue(1);

    const app = getApp();
    const reached = vi.fn();
    app.post(
      "/v1/forwarding/destinations",
      (c) => (reached(), c.json({ ok: true })),
    );
    app.post("/v1/mailboxes", (c) => (reached(), c.json({ ok: true })));
    app.post("/v1/emails", (c) => (reached(), c.json({ ok: true })));

    for (const path of [
      "/v1/forwarding/destinations",
      "/v1/mailboxes",
      "/v1/emails",
    ]) {
      const response = await app.request(`http://localhost/api${path}`, {
        method: "POST",
        headers: {
          Authorization: "Bearer mcp-write-key",
          "x-dz23-mcp-tool": "unrelated-tool",
          "x-dz23-mcp-confirmed": "true",
          "Content-Type": "application/json",
        },
        body: "{}",
      });

      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toMatchObject({
        error: { code: "FORBIDDEN" },
      });
    }

    expect(mockHasModuleEntitlement).toHaveBeenCalledTimes(3);
    expect(reached).not.toHaveBeenCalled();
  });

  it("fails closed when Redis rate limiting is unavailable", async () => {
    mockGetTeamFromToken.mockResolvedValue({
      id: 1,
      apiRateLimit: 2,
      apiKeyId: 11,
      apiKey: { domainId: null },
    });
    mockRedis.incr.mockRejectedValue(new Error("redis unavailable"));

    const app = getApp();
    const reached = vi.fn();
    app.get("/v1/ping", (c) => (reached(), c.json({ ok: true })));

    const response = await app.request("http://localhost/api/v1/ping", {
      headers: { Authorization: "Bearer test-key" },
    });

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "SERVICE_UNAVAILABLE" },
    });
    expect(reached).not.toHaveBeenCalled();
  });

  it("restricts SENDING keys to email submission routes", async () => {
    mockGetTeamFromToken.mockResolvedValue({
      id: 1,
      apiRateLimit: 100,
      apiKeyId: 11,
      apiKey: { domainId: null, permission: "SENDING" },
    });
    mockRedis.incr.mockResolvedValue(1);
    mockRedis.expire.mockResolvedValue(1);
    mockRedis.ttl.mockResolvedValue(1);

    const app = getApp();
    app.get("/v1/emails", (c) => c.json({ ok: true }));
    app.post("/v1/emails", (c) => c.json({ ok: true }));

    const read = await app.request("http://localhost/api/v1/emails", {
      headers: { Authorization: "Bearer sending-key" },
    });
    expect(read.status).toBe(403);

    const send = await app.request("http://localhost/api/v1/emails", {
      method: "POST",
      headers: { Authorization: "Bearer sending-key" },
    });
    expect(send.status).toBe(200);
  });

  it("fails closed for MCP_WRITE mutations outside the explicit capability matrix", async () => {
    mockGetTeamFromToken.mockResolvedValue({
      id: 1,
      apiRateLimit: 100,
      apiKeyId: 11,
      apiKey: { domainId: null, permission: "MCP_WRITE" },
    });
    mockRedis.incr.mockResolvedValue(1);
    mockRedis.expire.mockResolvedValue(1);
    mockRedis.ttl.mockResolvedValue(1);

    const app = getApp();
    const reached = vi.fn();
    app.post("/v1/domains", (c) => (reached("domain"), c.json({ ok: true })));
    app.post(
      "/v1/contactBooks",
      (c) => (reached("contact"), c.json({ ok: true })),
    );
    app.post("/v1/emails", (c) => (reached("send"), c.json({ ok: true })));

    const unsupported = await app.request(
      "http://localhost/api/v1/contactBooks",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer mcp-write-key",
          "x-dz23-mcp-tool": "create_contact_book",
          "x-dz23-mcp-confirmed": "true",
        },
      },
    );
    expect(unsupported.status).toBe(403);

    const missingContext = await app.request(
      "http://localhost/api/v1/domains",
      {
        method: "POST",
        headers: { Authorization: "Bearer mcp-write-key" },
      },
    );
    expect(missingContext.status).toBe(403);

    const wrongTool = await app.request("http://localhost/api/v1/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer mcp-write-key",
        "x-dz23-mcp-tool": "create_domain",
        "x-dz23-mcp-confirmed": "true",
      },
    });
    expect(wrongTool.status).toBe(403);
    expect(reached).not.toHaveBeenCalled();
  });

  it("fails closed for MCP_WRITE GET routes outside the explicit read matrix", async () => {
    mockGetTeamFromToken.mockResolvedValue({
      id: 1,
      apiRateLimit: 100,
      apiKeyId: 11,
      apiKey: { domainId: null, permission: "MCP_WRITE" },
    });
    mockRedis.incr.mockResolvedValue(1);
    mockRedis.expire.mockResolvedValue(1);
    mockRedis.ttl.mockResolvedValue(1);

    const app = getApp();
    const reached = vi.fn();
    app.get("/v1/admin/export", (c) => {
      reached();
      return c.json({ ok: true });
    });

    const response = await app.request("http://localhost/api/v1/admin/export", {
      headers: { Authorization: "Bearer mcp-write-key" },
    });

    expect(response.status).toBe(403);
    expect(reached).not.toHaveBeenCalled();
  });

  it("returns auth error from middleware", async () => {
    mockGetTeamFromToken.mockRejectedValue(
      new UnsendApiError({
        code: "UNAUTHORIZED",
        message: "No Authorization header provided",
      }),
    );

    const app = getApp();
    app.get("/v1/ping", (c) => c.json({ ok: true }));

    const response = await app.request("http://localhost/api/v1/ping");

    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body).toMatchObject({
      error: {
        code: "UNAUTHORIZED",
      },
    });
  });

  it("rejects oversized request bodies before auth or schema parsing", async () => {
    const app = getApp();
    const reached = vi.fn();
    app.post("/v1/ping", (c) => (reached(), c.json({ ok: true })));

    const response = await app.request("http://localhost/api/v1/ping", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ payload: "x".repeat(30 * 1024 * 1024) }),
    });

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "PAYLOAD_TOO_LARGE" },
    });
    expect(reached).not.toHaveBeenCalled();
    expect(mockGetTeamFromToken).not.toHaveBeenCalled();
  });

  it("never reaches a route without a valid API key, even with encoded line terminators in the path", async () => {
    mockGetTeamFromToken.mockRejectedValue(
      new UnsendApiError({ code: "UNAUTHORIZED", message: "No API key" }),
    );

    const app = getApp();
    const reached = vi.fn();
    // A mix of static and parameterised routes, as in the real API.
    app.get("/v1/domains", (c) => (reached("domains"), c.json({ ok: true })));
    app.get(
      "/v1/emails/:emailId",
      (c) => (reached("email"), c.json({ ok: true })),
    );
    app.post("/v1/emails", (c) => (reached("send"), c.json({ ok: true })));
    app.get(
      "/v1/contactBooks/:id/contacts/:contactId",
      (c) => (reached("contact"), c.json({ ok: true })),
    );

    const paths = [
      "/api/v1/domains",
      "/api/v1/domains%0A",
      "/api/v1/domains%0D",
      "/api/v1/domains%E2%80%A8",
      "/api/v1/domains%E2%80%A9",
      "/api/v1/emails/abc",
      "/api/v1/emails/abc%0A",
      "/api/v1/emails/abc%E2%80%A8",
      "/api/v1/emails/%0A",
      "/api/v1/contactBooks/1/contacts/2%0A",
      "/api/v1/contactBooks/1%0A/contacts/2",
    ];
    for (const path of paths) {
      const response = await app.request(`http://localhost${path}`);
      expect(response.status, path).toBe(401);
    }
    const send = await app.request("http://localhost/api/v1/emails%0A", {
      method: "POST",
    });
    expect([401, 404]).toContain(send.status);

    expect(reached).not.toHaveBeenCalled();
  });

  it("keeps normal Send, Forward, and Mailbox routes available when MCP is disabled", async () => {
    const envState = env as unknown as Record<string, boolean | undefined>;
    const original = envState.DZ23_MCP_ENABLED;
    envState.DZ23_MCP_ENABLED = false;
    try {
      mockGetTeamFromToken.mockResolvedValue({
        id: 1,
        apiRateLimit: 100,
        apiKeyId: 12,
        apiKey: { domainId: null, permission: "FULL" },
      });
      mockRedis.incr.mockResolvedValue(1);
      mockRedis.expire.mockResolvedValue(1);
      mockRedis.ttl.mockResolvedValue(1);

      const app = getApp();
      const reached = vi.fn();
      app.post("/v1/emails", (c) => (reached("send"), c.json({ ok: true })));
      app.post(
        "/v1/forwarding/destinations",
        (c) => (reached("forward"), c.json({ ok: true })),
      );
      app.post(
        "/v1/mailboxes",
        (c) => (reached("mailbox"), c.json({ ok: true })),
      );

      for (const [path, module] of [
        ["/v1/emails", "send"],
        ["/v1/forwarding/destinations", "forward"],
        ["/v1/mailboxes", "mailbox"],
      ] as const) {
        const response = await app.request(`http://localhost/api${path}`, {
          method: "POST",
          headers: { Authorization: "Bearer normal-api-key" },
        });
        expect(response.status, path).toBe(200);
        expect(await response.json()).toEqual({ ok: true });
        expect(reached).toHaveBeenCalledWith(module);
      }
    } finally {
      envState.DZ23_MCP_ENABLED = original;
    }
  });
});
