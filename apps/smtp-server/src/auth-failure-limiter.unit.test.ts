import { describe, expect, it } from "vitest";
import { SmtpAuthFailureLimiter } from "./auth-failure-limiter";

describe("SmtpAuthFailureLimiter", () => {
  it("applies progressive delay and locks after the configured failures", async () => {
    let now = 1_000;
    const delays: number[] = [];
    const limiter = new SmtpAuthFailureLimiter({
      maxFailures: 3,
      lockoutMs: 10_000,
      delayMs: 100,
      now: () => now,
      sleep: async (milliseconds) => delays.push(milliseconds),
    });

    limiter.recordFailure("ip:user");
    await expect(limiter.beforeAttempt("ip:user")).resolves.toBe(true);
    limiter.recordFailure("ip:user");
    await expect(limiter.beforeAttempt("ip:user")).resolves.toBe(true);
    limiter.recordFailure("ip:user");

    await expect(limiter.beforeAttempt("ip:user")).resolves.toBe(false);
    expect(limiter.isLocked("ip:user")).toBe(true);
    expect(delays).toEqual([100, 200]);

    now += 10_001;
    await expect(limiter.beforeAttempt("ip:user")).resolves.toBe(true);
  });

  it("expires failures and clears the key after success", async () => {
    let now = 1_000;
    const limiter = new SmtpAuthFailureLimiter({
      windowMs: 100,
      now: () => now,
      delayMs: 0,
    });

    limiter.recordFailure("ip:user");
    now += 101;
    await expect(limiter.beforeAttempt("ip:user")).resolves.toBe(true);
    limiter.recordFailure("ip:user");
    limiter.recordSuccess("ip:user");
    expect(limiter.isLocked("ip:user")).toBe(false);
  });
});
