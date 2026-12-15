import { describe, expect, it } from "vitest";
import { billingLifecycleTransition, deriveBillingLifecycle } from "./billing-lifecycle";

const periodEnd = new Date("2026-01-10T00:00:00.000Z");

describe("billing lifecycle", () => {
  it("keeps an active subscription entitled through renewal", () => {
    expect(deriveBillingLifecycle({ status: "active", currentPeriodEnd: periodEnd })).toMatchObject({ phase: "ACTIVE", entitled: true });
  });

  it("allows past_due during the seven-day grace period", () => {
    expect(deriveBillingLifecycle({ status: "past_due", currentPeriodEnd: periodEnd, now: new Date("2026-01-15T00:00:00.000Z") })).toMatchObject({ phase: "GRACE", entitled: true, gracePeriodEndsAt: new Date("2026-01-17T00:00:00.000Z") });
  });

  it("suspends after grace and reactivates on a later active status", () => {
    const suspended = deriveBillingLifecycle({ status: "past_due", currentPeriodEnd: periodEnd, now: new Date("2026-01-18T00:00:00.000Z") });
    const active = deriveBillingLifecycle({ status: "active", currentPeriodEnd: new Date("2026-02-10T00:00:00.000Z") });
    expect(suspended).toMatchObject({ phase: "SUSPENDED", entitled: false });
    expect(billingLifecycleTransition(suspended, active)).toMatchObject({ action: "BILLING_ACTIVE", entitled: true });
  });

  it("handles cancellation and compensating refund as non-entitled", () => {
    expect(deriveBillingLifecycle({ status: "canceled", currentPeriodEnd: null })).toMatchObject({ phase: "CANCELED", entitled: false });
    expect(deriveBillingLifecycle({ status: "active", currentPeriodEnd: periodEnd, refunded: true })).toMatchObject({ phase: "REFUNDED", entitled: false });
  });
});
