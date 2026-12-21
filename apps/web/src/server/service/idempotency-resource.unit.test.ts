import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockRedis } = vi.hoisted(() => ({
  mockDb: {
    apiIdempotencyRecord: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
  },
  mockRedis: {
    set: vi.fn(),
    del: vi.fn(),
  },
}));

vi.mock("~/server/db", () => ({ db: mockDb }));
vi.mock("~/server/redis", () => ({
  getRedis: () => mockRedis,
  redisKey: (key: string) => key,
}));

import { IdempotencyService } from "~/server/service/idempotency-service";
import { canonicalizePayload } from "~/server/utils/idempotency";

const record = {
  teamId: 7,
  id: "record-1",
  idempotencyKey: "domain-create-123456",
  bodyHash: "",
  emailIds: [],
  operation: "create_domain",
  response: { id: 42, name: "example.test" },
  expiresAt: new Date(Date.now() + 60_000),
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("resource API idempotency", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.apiIdempotencyRecord.findUnique.mockResolvedValue(null);
    mockDb.apiIdempotencyRecord.upsert.mockResolvedValue(record);
    mockRedis.set.mockResolvedValue("OK");
    mockRedis.del.mockResolvedValue(1);
  });

  it("stores a result and replays it without executing the operation twice", async () => {
    const operation = vi
      .fn()
      .mockResolvedValue({ id: 42, name: "example.test" });
    const input = {
      teamId: 7,
      idemKey: "domain-create-123456",
      payload: { name: "example.test", region: "us-east-1" },
      operationName: "create_domain",
      operation,
    };

    const first = await IdempotencyService.withResourceIdempotency(input);
    expect(first).toEqual({ id: 42, name: "example.test" });
    expect(operation).toHaveBeenCalledTimes(1);
    expect(mockDb.apiIdempotencyRecord.upsert).toHaveBeenCalledOnce();
    const upsertArgs = mockDb.apiIdempotencyRecord.upsert.mock
      .calls[0]?.[0] as {
      create: { bodyHash: string };
    };

    mockDb.apiIdempotencyRecord.findUnique.mockResolvedValue({
      ...record,
      bodyHash: upsertArgs.create.bodyHash,
    });
    const replay = await IdempotencyService.withResourceIdempotency(input);
    expect(replay).toEqual({ id: 42, name: "example.test" });
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it("rejects reuse with a different payload or operation", async () => {
    const operation = vi.fn().mockResolvedValue({ id: 42 });
    mockDb.apiIdempotencyRecord.findUnique.mockResolvedValue({
      ...record,
      bodyHash: "different-body",
    });

    await expect(
      IdempotencyService.withResourceIdempotency({
        teamId: 7,
        idemKey: "domain-create-123456",
        payload: { name: "other.test", region: "us-east-1" },
        operationName: "create_domain",
        operation,
      }),
    ).rejects.toMatchObject({ code: "NOT_UNIQUE" });
    expect(operation).not.toHaveBeenCalled();
  });

  it("fails closed when another request owns the lock", async () => {
    mockRedis.set.mockResolvedValue(null);
    const operation = vi.fn().mockResolvedValue({ id: 42 });

    await expect(
      IdempotencyService.withResourceIdempotency({
        teamId: 7,
        idemKey: "domain-create-123456",
        payload: { name: "example.test", region: "us-east-1" },
        operationName: "create_domain",
        operation,
      }),
    ).rejects.toMatchObject({ code: "NOT_UNIQUE" });
    expect(operation).not.toHaveBeenCalled();
  });

  it("replaces an expired result instead of treating it as in progress", async () => {
    mockDb.apiIdempotencyRecord.findUnique.mockResolvedValue({
      ...record,
      bodyHash: canonicalizePayload({
        name: "example.test",
        region: "us-east-1",
      }).bodyHash,
      expiresAt: new Date(Date.now() - 1_000),
      response: null,
    });
    const operation = vi.fn().mockResolvedValue({ id: 43 });

    const result = await IdempotencyService.withResourceIdempotency({
      teamId: 7,
      idemKey: "domain-create-123456",
      payload: { name: "example.test", region: "us-east-1" },
      operationName: "create_domain",
      operation,
    });

    expect(result).toEqual({ id: 43 });
    expect(operation).toHaveBeenCalledOnce();
    expect(mockDb.apiIdempotencyRecord.upsert).toHaveBeenCalledOnce();
  });

  it("redacts one-time secrets from the durable replay record", async () => {
    const operation = vi
      .fn()
      .mockResolvedValue({ id: 42, token: "secret-once" });
    const result = await IdempotencyService.withResourceIdempotency<
      { name: string },
      { id: number; token: string }
    >({
      teamId: 7,
      idemKey: "key-create-123456",
      payload: { name: "agent-key" },
      operationName: "create_api_key",
      rejectReplay: true,
      cacheResponse: ({ id }) => ({ id }),
      operation,
    });

    expect(result).toEqual({ id: 42, token: "secret-once" });
    const args = mockDb.apiIdempotencyRecord.upsert.mock.calls[0]?.[0] as {
      create: { response: { token?: string } };
    };
    expect(args.create.response).not.toHaveProperty("token");
  });

  it("rejects a replay of a one-time secret response", async () => {
    mockDb.apiIdempotencyRecord.findUnique.mockResolvedValue({
      ...record,
      operation: "create_api_key",
      bodyHash: "same-body",
      response: { id: 42, token: undefined },
    });
    const operation = vi.fn();

    await expect(
      IdempotencyService.withResourceIdempotency({
        teamId: 7,
        idemKey: "key-create-123456",
        payload: { name: "agent-key" },
        operationName: "create_api_key",
        rejectReplay: true,
        operation,
      }),
    ).rejects.toMatchObject({ code: "NOT_UNIQUE" });
    expect(operation).not.toHaveBeenCalled();
  });
});
