import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  redis: { incr: vi.fn(), expire: vi.fn(), ttl: vi.fn(), set: vi.fn() },
  listPublicMailboxes: vi.fn(),
  listPublicMailboxLabels: vi.fn(),
  createPublicMailboxLabel: vi.fn(),
  listPublicMailboxMessages: vi.fn(),
  getPublicMailboxMessage: vi.fn(),
  withResourceIdempotency: vi.fn(),
}));

vi.mock("~/server/public-api/auth", () => ({ getTeamFromToken: mocks.auth }));
vi.mock("~/server/redis", () => ({
  getRedis: () => mocks.redis,
  redisKey: (key: string) => key,
}));
vi.mock("~/server/service/idempotency-service", () => ({
  IdempotencyService: {
    withResourceIdempotency: mocks.withResourceIdempotency,
  },
}));
vi.mock("~/server/service/mailbox-public-service", () => ({
  listPublicMailboxes: mocks.listPublicMailboxes,
  listPublicMailboxLabels: mocks.listPublicMailboxLabels,
  createPublicMailboxLabel: mocks.createPublicMailboxLabel,
  listPublicMailboxMessages: mocks.listPublicMailboxMessages,
  getPublicMailboxMessage: mocks.getPublicMailboxMessage,
}));
vi.mock("~/utils/common", () => ({ isSelfHosted: () => false }));

import { getApp } from "~/server/public-api/hono";
import registerMailboxRoutes from "~/server/public-api/api/mailbox";

const mailboxId = "cjld2cyuq0000t3rmniod1fr";
const createdAt = new Date("2026-12-18T10:00:00.000Z");

describe("public Mailbox API", () => {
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
    mocks.withResourceIdempotency.mockImplementation(
      async ({ operation }: { operation: () => Promise<unknown> }) =>
        operation(),
    );
  });

  it("lists only the authenticated tenant mailbox data", async () => {
    mocks.listPublicMailboxes.mockResolvedValue([
      {
        id: mailboxId,
        address: "inbox@example.test",
        displayName: "Inbox",
        quotaBytes: "2147483648",
        storeProvisionedAt: createdAt,
      },
    ]);
    const app = getApp();
    registerMailboxRoutes(app);

    const response = await app.request("http://localhost/api/v1/mailboxes", {
      headers: { Authorization: "Bearer full-key" },
    });

    expect(response.status).toBe(200);
    expect(mocks.listPublicMailboxes).toHaveBeenCalledWith(42);
    await expect(response.json()).resolves.toMatchObject([
      { id: mailboxId, quotaBytes: "2147483648" },
    ]);
  });

  it("creates a label through tenant-scoped idempotency", async () => {
    mocks.createPublicMailboxLabel.mockResolvedValue({
      id: "cjld2cyuq0000t3rmniod1fs",
      name: "Financeiro",
      color: "#123456",
    });
    const app = getApp();
    registerMailboxRoutes(app);
    const response = await app.request(
      `http://localhost/api/v1/mailboxes/${mailboxId}/labels`,
      {
        method: "POST",
        headers: {
          Authorization: "Bearer full-key",
          "Content-Type": "application/json",
          "Idempotency-Key": "mailbox-label-create-001",
        },
        body: JSON.stringify({ name: "Financeiro", color: "#123456" }),
      },
    );

    expect(response.status).toBe(200);
    expect(mocks.createPublicMailboxLabel).toHaveBeenCalledWith(
      42,
      { mailboxId, name: "Financeiro", color: "#123456" },
      expect.objectContaining({
        actor: "api",
        operation: "create_mailbox_label",
      }),
    );
  });
});
