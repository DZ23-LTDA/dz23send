import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockEval, mockDel, mockWarn } = vi.hoisted(() => ({
  mockEval: vi.fn(),
  mockDel: vi.fn(),
  mockWarn: vi.fn(),
}));

vi.mock("~/env", () => ({
  env: {
    SMTP_AUTH_RATE_LIMIT: 5,
    SMTP_AUTH_SOURCE_RATE_LIMIT: 20,
    SMTP_AUTH_LOCKOUT_SECONDS: 900,
  },
}));
vi.mock("~/server/redis", () => ({
  getRedis: () => ({ eval: mockEval, del: mockDel }),
  redisKey: (key: string) => key,
}));
vi.mock("~/server/logger/log", () => ({
  logger: { warn: mockWarn },
}));

import {
  allowSmtpAuthAttempt,
  clearSmtpAuthFailures,
} from "~/server/smtp-auth-rate-limit";

describe("distributed SMTP AUTH failure limiter", () => {
  beforeEach(() => {
    mockEval.mockReset();
    mockDel.mockReset();
    mockWarn.mockReset();
  });

  it("uses the Redis atomic decision and never exposes the source in the key", async () => {
    mockEval.mockResolvedValue(1);

    await expect(
      allowSmtpAuthAttempt("192.0.2.10", "user@example.test"),
    ).resolves.toBe(true);

    expect(mockEval).toHaveBeenCalledWith(
      expect.stringContaining("sourceCurrent"),
      2,
      expect.stringMatching(/^smtp-auth-failure:[0-9a-f]{64}$/),
      expect.stringMatching(/^smtp-auth-source-failure:[0-9a-f]{64}$/),
      "5",
      "20",
      "900",
    );
    const redisKey = String((mockEval.mock.calls[0] as unknown[])[2]);
    expect(redisKey).not.toContain("192.0.2.10");
    expect(redisKey).not.toContain("user@example.test");
  });

  it("rejects a locked source/user pair", async () => {
    mockEval.mockResolvedValue(0);

    await expect(
      allowSmtpAuthAttempt("192.0.2.10", "user@example.test"),
    ).resolves.toBe(false);

    expect(mockWarn).toHaveBeenCalledWith(
      {
        authIdentity: expect.stringMatching(/^[0-9a-f]{64}$/),
        lockoutSeconds: 900,
      },
      "SMTP AUTH lockout enforced",
    );
    const logged = JSON.stringify(mockWarn.mock.calls[0]);
    expect(logged).not.toContain("192.0.2.10");
    expect(logged).not.toContain("user@example.test");
  });

  it("clears failures after a successful authentication", async () => {
    mockDel.mockResolvedValue(1);

    await clearSmtpAuthFailures("192.0.2.10", "user@example.test");

    expect(mockDel).toHaveBeenCalledWith(
      expect.stringMatching(/^smtp-auth-failure:[0-9a-f]{64}$/),
    );
  });

  it("uses a source-wide bucket so changing usernames cannot bypass lockout", async () => {
    mockEval.mockResolvedValue(0);

    await expect(
      allowSmtpAuthAttempt("192.0.2.10", "different-user@example.test"),
    ).resolves.toBe(false);

    const args = mockEval.mock.calls[0] as unknown[];
    expect(args[3]).toMatch(/^smtp-auth-source-failure:[0-9a-f]{64}$/);
    expect(String(args[3])).not.toContain("192.0.2.10");
    expect(String(args[3])).not.toContain("different-user@example.test");
  });
});
