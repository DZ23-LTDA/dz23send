import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  syncStripeData: vi.fn(),
  loggerError: vi.fn(),
}));

vi.mock("~/server/db", () => ({ db: { team: { findMany: mocks.findMany } } }));
vi.mock("~/server/logger/log", () => ({
  logger: { error: mocks.loggerError, info: vi.fn(), warn: vi.fn() },
}));
vi.mock("./payments", () => ({ syncStripeData: mocks.syncStripeData }));

import { reconcileStripeBilling } from "./stripe-reconciliation";

describe("Stripe billing reconciliation", () => {
  beforeEach(() => {
    mocks.findMany.mockReset();
    mocks.syncStripeData.mockReset();
    mocks.loggerError.mockReset();
    mocks.syncStripeData.mockResolvedValue(undefined);
  });

  it("sweeps every tenant in deterministic pages and reuses the sync authority", async () => {
    mocks.findMany
      .mockResolvedValueOnce([
        { id: 10, stripeCustomerId: "cus_10" },
        { id: 20, stripeCustomerId: "cus_20" },
      ])
      .mockResolvedValueOnce([{ id: 30, stripeCustomerId: "cus_30" }]);

    const now = new Date("2026-12-27T00:00:00.000Z");
    const result = await reconcileStripeBilling({ pageSize: 2, now });

    expect(result).toEqual({ scanned: 3, reconciled: 3, failed: 0 });
    expect(mocks.syncStripeData).toHaveBeenCalledTimes(3);
    expect(mocks.syncStripeData).toHaveBeenNthCalledWith(1, "cus_10", undefined, {
      now,
    });
    expect(mocks.findMany).toHaveBeenNthCalledWith(2, {
      where: { stripeCustomerId: { not: null } },
      select: { id: true, stripeCustomerId: true },
      orderBy: { id: "asc" },
      cursor: { id: 20 },
      skip: 1,
      take: 2,
    });
  });

  it("keeps reconciling other tenants when one provider call fails", async () => {
    mocks.findMany
      .mockResolvedValueOnce([
        { id: 10, stripeCustomerId: "cus_down" },
        { id: 20, stripeCustomerId: "cus_ok" },
      ])
      .mockResolvedValueOnce([]);
    mocks.syncStripeData
      .mockRejectedValueOnce(new Error("Stripe unavailable"))
      .mockResolvedValueOnce(undefined);

    const result = await reconcileStripeBilling({ pageSize: 100 });

    expect(result).toEqual({ scanned: 2, reconciled: 1, failed: 1 });
    expect(mocks.syncStripeData).toHaveBeenCalledTimes(2);
    expect(mocks.loggerError).toHaveBeenCalledTimes(1);
  });
});
