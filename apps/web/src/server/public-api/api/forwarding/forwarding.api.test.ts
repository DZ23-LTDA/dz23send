import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  redis: { incr: vi.fn(), expire: vi.fn(), ttl: vi.fn(), set: vi.fn() },
  listDestinations: vi.fn(),
  createDestination: vi.fn(),
  revokeDestination: vi.fn(),
  listAliases: vi.fn(),
  createAlias: vi.fn(),
  listMxCutoverPlans: vi.fn(),
  inspectMxCutoverPlan: vi.fn(),
  verifyMxCutoverPlan: vi.fn(),
  createMxCutoverPlan: vi.fn(),
  beginMxCutoverParallel: vi.fn(),
  activateMxCutover: vi.fn(),
  rollbackMxCutover: vi.fn(),
}));

vi.mock("~/server/public-api/auth", () => ({ getTeamFromToken: mocks.auth }));
vi.mock("~/server/redis", () => ({
  getRedis: () => mocks.redis,
  redisKey: (key: string) => key,
}));
vi.mock("~/server/db", () => ({ db: {} }));
vi.mock("~/server/service/idempotency-service", () => ({
  IdempotencyService: {
    withResourceIdempotency: vi.fn(
      async ({ operation }: { operation: () => Promise<unknown> }) =>
        operation(),
    ),
  },
}));
vi.mock("~/server/service/audit-log", () => ({
  appendAuditLog: vi.fn(),
}));
vi.mock("~/server/service/alias-service", () => ({
  MAX_DESTINATIONS_PER_ALIAS: 10,
  listForwardingDestinations: mocks.listDestinations,
  createForwardingDestination: mocks.createDestination,
  revokeForwardingDestination: mocks.revokeDestination,
  listAliases: mocks.listAliases,
  createAlias: mocks.createAlias,
}));
vi.mock("~/server/service/mx-cutover-service", () => ({
  listMxCutoverPlans: mocks.listMxCutoverPlans,
  inspectMxCutoverPlan: mocks.inspectMxCutoverPlan,
  verifyMxCutoverPlan: mocks.verifyMxCutoverPlan,
  createMxCutoverPlan: mocks.createMxCutoverPlan,
  beginMxCutoverParallel: mocks.beginMxCutoverParallel,
  activateMxCutover: mocks.activateMxCutover,
  rollbackMxCutover: mocks.rollbackMxCutover,
}));
vi.mock("~/utils/common", () => ({ isSelfHosted: () => false }));

import { getApp } from "~/server/public-api/hono";
import createAlias from "~/server/public-api/api/forwarding/create-alias";
import createDestination from "~/server/public-api/api/forwarding/create-destination";
import getAliases from "~/server/public-api/api/forwarding/get-aliases";
import getDestinations from "~/server/public-api/api/forwarding/get-destinations";
import revokeDestination from "~/server/public-api/api/forwarding/revoke-destination";
import registerMxCutoverRoutes from "~/server/public-api/api/forwarding/mx-cutover";

const destinationId = "cjld2cyuq0000t3rmniod1fo";
const createdAt = new Date("2026-12-18T10:00:00.000Z");
const destination = () => ({
  id: destinationId,
  email: "destination@example.test",
  verifiedAt: createdAt,
  createdAt,
});
const alias = () => ({
  id: "cjld2cyuq0000t3rmniod1fq",
  teamId: 42,
  address: "alias@example.test",
  enabled: true,
  createdAt,
  updatedAt: createdAt,
  destinations: [{ destination: destination() }],
});

function appWithForwardingRoutes() {
  const app = getApp();
  getDestinations(app);
  createDestination(app);
  revokeDestination(app);
  getAliases(app);
  createAlias(app);
  registerMxCutoverRoutes(app);
  return app;
}

describe("public Forward API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({
      id: 42,
      apiRateLimit: 100,
      apiKeyId: 7,
      apiKey: { domainId: null, permission: "FULL" },
    });
    mocks.redis.incr.mockResolvedValue(1);
    mocks.redis.expire.mockResolvedValue(1);
    mocks.redis.ttl.mockResolvedValue(99);
  });

  it("lists both resources with the authenticated tenant", async () => {
    mocks.listDestinations.mockResolvedValue([destination()]);
    mocks.listAliases.mockResolvedValue([alias()]);
    const app = appWithForwardingRoutes();
    const headers = { Authorization: "Bearer full-key" };

    const destinations = await app.request(
      "http://localhost/api/v1/forwarding/destinations",
      { headers },
    );
    const aliases = await app.request(
      "http://localhost/api/v1/forwarding/aliases",
      { headers },
    );

    expect(destinations.status).toBe(200);
    expect(aliases.status).toBe(200);
    expect(mocks.listDestinations).toHaveBeenCalledWith(42);
    expect(mocks.listAliases).toHaveBeenCalledWith(42);
    await expect(aliases.json()).resolves.toMatchObject([
      { destinations: [{ id: destinationId }] },
    ]);
  });

  it("creates a destination and alias without returning the verification token", async () => {
    mocks.createDestination.mockResolvedValue({
      destination: destination(),
      verificationToken: "private-token",
    });
    mocks.createAlias.mockResolvedValue(alias());
    const app = appWithForwardingRoutes();
    const headers = {
      Authorization: "Bearer full-key",
      "Content-Type": "application/json",
    };

    const destinationResponse = await app.request(
      "http://localhost/api/v1/forwarding/destinations",
      {
        method: "POST",
        headers,
        body: JSON.stringify({ email: destination().email }),
      },
    );
    const aliasResponse = await app.request(
      "http://localhost/api/v1/forwarding/aliases",
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          address: alias().address,
          destinationIds: [destinationId],
        }),
      },
    );

    expect(destinationResponse.status).toBe(200);
    await expect(destinationResponse.json()).resolves.not.toHaveProperty(
      "verificationToken",
    );
    expect(aliasResponse.status).toBe(200);
    expect(mocks.createDestination).toHaveBeenCalledWith(
      42,
      destination().email,
    );
    expect(mocks.createAlias).toHaveBeenCalledWith(42, alias().address, [
      destinationId,
    ]);
  });

  it("passes the authenticated tenant to revocation and maps a cross-tenant miss", async () => {
    mocks.revokeDestination.mockRejectedValue(
      new Error("DESTINATION_NOT_FOUND"),
    );
    const app = appWithForwardingRoutes();
    const id = "cjld2cyuq0000t3rmniod1fp";
    const response = await app.request(
      `http://localhost/api/v1/forwarding/destinations/${id}`,
      { method: "DELETE", headers: { Authorization: "Bearer full-key" } },
    );

    expect(response.status).toBe(404);
    expect(mocks.revokeDestination).toHaveBeenCalledWith(42, id);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "NOT_FOUND" },
    });
  });

  it("rejects invalid Zod input before the alias service", async () => {
    const app = appWithForwardingRoutes();
    const response = await app.request(
      "http://localhost/api/v1/forwarding/aliases",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer full-key",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          address: "invalid",
          destinationIds: [destinationId, destinationId],
        }),
      },
    );

    expect(response.status).toBe(400);
    expect(mocks.createAlias).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toMatchObject({
      error: { name: "ZodError" },
    });
  });

  it("lists MX cutover plans for the authenticated tenant", async () => {
    const plan = {
      id: "cjld2cyuq0000t3rmniod1fr",
      teamId: 42,
      domain: "example.test",
      previousMx: ["old.example.test"],
      candidateMx: ["mx.example.test"],
      state: "PLANNED",
      dnsState: null,
      observedMx: null,
      dnsCheckedAt: null,
      createdAt,
      updatedAt: createdAt,
    };
    mocks.listMxCutoverPlans.mockResolvedValue([plan]);
    const response = await appWithForwardingRoutes().request(
      "http://localhost/api/v1/forwarding/mx-cutover-plans",
      { headers: { Authorization: "Bearer full-key" } },
    );

    expect(response.status).toBe(200);
    expect(mocks.listMxCutoverPlans).toHaveBeenCalledWith(42);
    await expect(response.json()).resolves.toMatchObject([
      { domain: "example.test", state: "PLANNED" },
    ]);
  });
});
