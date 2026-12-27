import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loggerError: vi.fn(),
  queue: vi.fn().mockImplementation(function () {
    return { upsertJobScheduler: vi.fn() };
  }),
  worker: vi.fn().mockImplementation(function () {
    return { on: vi.fn() };
  }),
}));

vi.mock("bullmq", () => ({ Queue: mocks.queue, Worker: mocks.worker }));
vi.mock("~/server/db", () => ({ db: { team: { findMany: vi.fn() } } }));
vi.mock("~/server/redis", () => ({
  BULL_PREFIX: "bull",
  getRedis: vi.fn(() => ({})),
}));
vi.mock("~/server/billing/usage", () => ({
  sendUsageToStripe: vi.fn(),
}));
vi.mock("~/lib/usage", () => ({
  getUsageDate: vi.fn(() => new Date("2026-12-27T00:00:00.000Z")),
  getUsageUnits: vi.fn(),
}));
vi.mock("~/server/logger/log", () => ({
  logger: { error: mocks.loggerError, info: vi.fn() },
}));

import { logUsageReportingFailure } from "./usage-job";

describe("usage reporting logging", () => {
  beforeEach(() => mocks.loggerError.mockReset());

  it("redacts free-form provider errors before adding a structured message", () => {
    const error = new Error(
      "billing failed for alice@example.com card 4111 1111 1111 1111 bearer sk_live_secret",
    );

    logUsageReportingFailure(error, 42);

    expect(mocks.loggerError).toHaveBeenCalledTimes(1);
    const [context] = mocks.loggerError.mock.calls[0] as [
      { message: string; err: Error; teamId: number },
    ];
    expect(context.teamId).toBe(42);
    expect(context.message).toContain("[REDACTED_EMAIL]");
    expect(context.message).toContain("[REDACTED_CARD]");
    expect(context.message).toContain("bearer [REDACTED]");
    expect(context.message).not.toContain("alice@example.com");
    expect(context.message).not.toContain("4111 1111 1111 1111");
    expect(context.message).not.toContain("sk_live_secret");
  });
});
