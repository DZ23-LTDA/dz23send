import { ApiPermission, ProductModule } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  hasModuleEntitlement: vi.fn(),
  redis: { incr: vi.fn(), expire: vi.fn(), ttl: vi.fn(), set: vi.fn() },
}));

vi.mock("~/server/public-api/auth", () => ({ getTeamFromToken: mocks.auth }));
vi.mock("~/server/billing/module-entitlements", () => ({
  hasModuleEntitlement: mocks.hasModuleEntitlement,
}));
vi.mock("~/server/redis", () => ({
  getRedis: () => mocks.redis,
  redisKey: (key: string) => key,
}));
vi.mock("~/utils/common", () => ({ isSelfHosted: () => false }));

import { getApp } from "~/server/public-api/hono";
import registerMcpCapabilitiesRoute from "~/server/public-api/api/mcp-capabilities";

describe("public MCP capability discovery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({
      id: 42,
      apiRateLimit: 100,
      apiKeyId: 7,
      apiKey: { domainId: null, permission: ApiPermission.MCP_READ },
    });
    mocks.redis.incr.mockResolvedValue(1);
    mocks.redis.expire.mockResolvedValue(1);
    mocks.redis.ttl.mockResolvedValue(99);
    mocks.hasModuleEntitlement.mockImplementation(
      async (_teamId: number, module: ProductModule) =>
        module !== ProductModule.FORWARD,
    );
  });

  it("returns the authenticated permission and tenant module state without secrets", async () => {
    const app = getApp();
    registerMcpCapabilitiesRoute(app);

    const response = await app.request(
      "http://localhost/api/v1/mcp/capabilities",
      { headers: { Authorization: "Bearer mcp-read-key" } },
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({
      protocol: "dz23-mcp",
      version: "0.1.0",
      scope: "authenticated-tenant",
      permission: "MCP_READ",
      modules: { send: true, forward: false, mailbox: true },
    });
    expect(mocks.hasModuleEntitlement).toHaveBeenCalledWith(
      42,
      ProductModule.SEND,
    );
    expect(JSON.stringify(body)).not.toContain("mcp-read-key");
  });

  it("allows MCP_WRITE discovery while preserving the same tenant boundary", async () => {
    mocks.auth.mockResolvedValue({
      id: 42,
      apiRateLimit: 100,
      apiKeyId: 8,
      apiKey: { domainId: null, permission: ApiPermission.MCP_WRITE },
    });
    const app = getApp();
    registerMcpCapabilitiesRoute(app);

    const response = await app.request(
      "http://localhost/api/v1/mcp/capabilities",
      { headers: { Authorization: "Bearer mcp-write-key" } },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      permission: "MCP_WRITE",
      modules: { send: true, forward: false, mailbox: true },
    });
    expect(mocks.hasModuleEntitlement).toHaveBeenCalledTimes(3);
  });
});
