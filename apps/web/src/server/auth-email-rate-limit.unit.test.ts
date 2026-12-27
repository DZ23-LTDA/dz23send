import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockRedis, mockLogger } = vi.hoisted(() => ({
  mockRedis: { eval: vi.fn() },
  mockLogger: { warn: vi.fn(), error: vi.fn() },
}));

vi.mock("~/server/redis", () => ({
  getRedis: () => mockRedis,
  redisKey: (key: string) => key,
}));
vi.mock("~/server/logger/log", () => ({ logger: mockLogger }));

import {
  enforceEmailSignInRateLimit,
  enforceEmailSignInIpRateLimit,
  getClientIp,
} from "./auth-email-rate-limit";

describe("auth email IP rate limit", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("DZ23_WEBAUTHN_LOCAL_SIMULATOR", "false");
    mockRedis.eval.mockReset();
    mockLogger.warn.mockReset();
    mockLogger.error.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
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
    expect(mockRedis.eval).not.toHaveBeenCalled();
  });

  it("denies when Redis is unavailable", async () => {
    mockRedis.eval.mockRejectedValue(new Error("redis unavailable"));
    const response = await enforceEmailSignInIpRateLimit(
      new Request("http://localhost", {
        headers: { "x-real-ip": "198.51.100.10" },
      }),
      5,
    );
    expect(response?.status).toBe(503);
  });

  it("returns 429 only after the configured limit", async () => {
    mockRedis.eval.mockResolvedValue(6);
    const response = await enforceEmailSignInIpRateLimit(
      new Request("http://localhost", {
        headers: { "x-real-ip": "198.51.100.10" },
      }),
      5,
    );
    expect(response?.status).toBe(429);
  });

  it("limits the normalized email identity without putting the address in the key", async () => {
    mockRedis.eval.mockResolvedValueOnce(1).mockResolvedValueOnce(6);

    const response = await enforceEmailSignInRateLimit(
      new Request("http://localhost", {
        headers: { "x-real-ip": "198.51.100.10" },
      }),
      " Admin@Example.Test ",
      5,
    );

    expect(response?.status).toBe(429);
    const identityKey = mockRedis.eval.mock.calls[1]?.[2] as string;
    expect(identityKey).toMatch(/^auth-email-rl:[a-f0-9]{64}$/);
    expect(identityKey).not.toContain("admin");
  });

  it("rejects an invalid identity before creating an identity limiter key", async () => {
    mockRedis.eval.mockResolvedValue(1);
    const response = await enforceEmailSignInRateLimit(
      new Request("http://localhost", {
        headers: { "x-real-ip": "198.51.100.10" },
      }),
      "not-an-email",
      5,
    );

    expect(response?.status).toBe(400);
    expect(mockRedis.eval).toHaveBeenCalledTimes(1);
  });

  it.each(["attacker-controlled", "1.2.3.4-invalid", "forged-ip-value"])(
    "rejects a non-IP forwarding value (%s)",
    (value) => {
      const request = new Request("http://localhost", {
        headers: { "x-forwarded-for": value },
      });
      expect(getClientIp(request)).toBeNull();
    },
  );

  it("accepts a valid IPv6 forwarding value", () => {
    const request = new Request("http://localhost", {
      headers: { "x-forwarded-for": "2001:db8::10, 10.0.0.1" },
    });
    expect(getClientIp(request)).toBe("2001:db8::10");
  });

  it("rejects client-controlled forwarding headers in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv(
      "DZ23_TRUSTED_PROXY_TOKEN",
      "trusted-proxy-test-token-012345678901234567890123",
    );

    const request = new Request("http://localhost", {
      headers: { "x-forwarded-for": "198.51.100.10" },
    });

    expect(getClientIp(request)).toBeNull();
  });

  it("uses only loopback for the explicit localhost simulator", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DZ23_WEBAUTHN_LOCAL_SIMULATOR", "true");
    vi.stubEnv("DZ23_WEBAUTHN_RP_ID", "localhost");
    vi.stubEnv("DZ23_WEBAUTHN_ORIGIN", "http://localhost:3000");

    const request = new Request("http://localhost", {
      headers: { "x-forwarded-for": "198.51.100.10" },
    });

    expect(getClientIp(request)).toBe("127.0.0.1");
  });

  it("accepts only the authenticated edge address in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv(
      "DZ23_TRUSTED_PROXY_TOKEN",
      "trusted-proxy-test-token-012345678901234567890123",
    );

    const request = new Request("http://localhost", {
      headers: {
        "x-dz23-client-ip": "198.51.100.10",
        "x-dz23-proxy-token":
          "trusted-proxy-test-token-012345678901234567890123",
        "x-forwarded-for": "203.0.113.99",
      },
    });

    expect(getClientIp(request)).toBe("198.51.100.10");
  });

  it("rejects an invalid edge token in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv(
      "DZ23_TRUSTED_PROXY_TOKEN",
      "trusted-proxy-test-token-012345678901234567890123",
    );

    const request = new Request("http://localhost", {
      headers: {
        "x-dz23-client-ip": "198.51.100.10",
        "x-dz23-proxy-token": "attacker-controlled-token",
      },
    });

    expect(getClientIp(request)).toBeNull();
  });

  it("uses one atomic Redis script with a TTL for each counter", async () => {
    mockRedis.eval.mockResolvedValue(1);
    await enforceEmailSignInIpRateLimit(
      new Request("http://localhost", {
        headers: { "x-real-ip": "198.51.100.10" },
      }),
      5,
    );

    expect(mockRedis.eval).toHaveBeenCalledWith(
      expect.stringContaining('redis.call("TTL", KEYS[1])'),
      1,
      "auth-rl:198.51.100.10",
      60,
    );
  });
});
