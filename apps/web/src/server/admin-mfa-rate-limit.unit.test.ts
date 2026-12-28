import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockEnv, mockEval, mockLogger, mockGetClientIp, mockRedisKey } =
  vi.hoisted(() => ({
    mockEnv: { ADMIN_MFA_RATE_LIMIT: 5 },
    mockEval: vi.fn(),
    mockLogger: { warn: vi.fn(), error: vi.fn() },
    mockGetClientIp: vi.fn(),
    mockRedisKey: vi.fn((key: string) => `prefixed:${key}`),
  }));

vi.mock("~/env", () => ({ env: mockEnv }));
vi.mock("~/server/auth-email-rate-limit", () => ({
  getClientIp: mockGetClientIp,
}));
vi.mock("~/server/logger/log", () => ({ logger: mockLogger }));
vi.mock("~/server/redis", () => ({
  getRedis: () => ({ eval: mockEval }),
  redisKey: mockRedisKey,
}));

import { enforceAdminMfaRateLimit } from "./admin-mfa-rate-limit";

describe("admin MFA rate limit", () => {
  beforeEach(() => {
    mockEval.mockReset();
    mockLogger.warn.mockReset();
    mockLogger.error.mockReset();
    mockGetClientIp.mockReset();
    mockGetClientIp.mockReturnValue("203.0.113.10");
  });

  it("increments independent user and source buckets atomically", async () => {
    mockEval.mockResolvedValue(1);

    const result = await enforceAdminMfaRateLimit(
      new Request("https://admin.example.test/api/admin/mfa"),
      42,
    );

    expect(result).toBeNull();
    expect(mockEval).toHaveBeenCalledWith(
      expect.stringContaining("sourceCurrent"),
      2,
      "prefixed:admin-mfa-user-rl:42",
      "prefixed:admin-mfa-source-rl:203.0.113.10",
      "5",
      "300",
    );
  });

  it("rejects when either the user or source bucket is exhausted", async () => {
    mockEval.mockResolvedValue(0);

    const result = await enforceAdminMfaRateLimit(
      new Request("https://admin.example.test/api/admin/mfa"),
      42,
    );

    expect(result?.status).toBe(429);
    expect(mockLogger.warn).toHaveBeenCalledWith(
      { userId: 42, ip: "203.0.113.10" },
      "Admin MFA rate limit exceeded",
    );
  });

  it("fails closed when the client source cannot be established", async () => {
    mockGetClientIp.mockReturnValue(null);

    const result = await enforceAdminMfaRateLimit(
      new Request("https://admin.example.test/api/admin/mfa"),
      42,
    );

    expect(result?.status).toBe(503);
    expect(mockEval).not.toHaveBeenCalled();
  });
});
