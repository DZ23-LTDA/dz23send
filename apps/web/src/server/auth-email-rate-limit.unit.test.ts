import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockRedis, mockLogger } = vi.hoisted(() => ({
  mockRedis: { incr: vi.fn(), expire: vi.fn() },
  mockLogger: { warn: vi.fn(), error: vi.fn() },
}));

vi.mock("~/server/redis", () => ({
  getRedis: () => mockRedis,
  redisKey: (key: string) => key,
}));
vi.mock("~/server/logger/log", () => ({ logger: mockLogger }));

import {
  enforceEmailSignInIpRateLimit,
  getClientIp,
} from "./auth-email-rate-limit";

describe("auth email IP rate limit", () => {
  beforeEach(() => {
    mockRedis.incr.mockReset();
    mockRedis.expire.mockReset();
    mockLogger.warn.mockReset();
    mockLogger.error.mockReset();
  });

  it("parses the first forwarded IP", () => {
    const request = new Request("http://localhost", {
      headers: { "x-forwarded-for": "198.51.100.10, 10.0.0.1" },
    });
    expect(getClientIp(request)).toBe("198.51.100.10");
  });

  it("denies when no client IP is available", async () => {
    const response = await enforceEmailSignInIpRateLimit(
      new Request("http://localhost"),
      5,
    );
    expect(response?.status).toBe(503);
    expect(mockRedis.incr).not.toHaveBeenCalled();
  });

  it("denies when Redis is unavailable", async () => {
    mockRedis.incr.mockRejectedValue(new Error("redis unavailable"));
    const response = await enforceEmailSignInIpRateLimit(
      new Request("http://localhost", {
        headers: { "x-real-ip": "198.51.100.10" },
      }),
      5,
    );
    expect(response?.status).toBe(503);
  });

  it("returns 429 only after the configured limit", async () => {
    mockRedis.incr.mockResolvedValue(6);
    mockRedis.expire.mockResolvedValue(1);
    const response = await enforceEmailSignInIpRateLimit(
      new Request("http://localhost", {
        headers: { "x-real-ip": "198.51.100.10" },
      }),
      5,
    );
    expect(response?.status).toBe(429);
  });
});
