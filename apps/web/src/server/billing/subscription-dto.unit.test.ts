import { describe, expect, it } from "vitest";
import {
  SAFE_SUBSCRIPTION_SELECT,
  toSafePaymentMethod,
  toSafeSubscriptionDetails,
} from "./subscription-dto";

describe("subscription response DTO", () => {
  it("defines an explicit minimal database projection", () => {
    expect(SAFE_SUBSCRIPTION_SELECT).toEqual({
      status: true,
      currentPeriodEnd: true,
      currentPeriodStart: true,
      cancelAtPeriodEnd: true,
      paymentMethod: true,
    });
    expect(SAFE_SUBSCRIPTION_SELECT).not.toHaveProperty("id");
    expect(SAFE_SUBSCRIPTION_SELECT).not.toHaveProperty("priceId");
    expect(SAFE_SUBSCRIPTION_SELECT).not.toHaveProperty("revocationReason");
  });

  it("keeps only display-safe card fields", () => {
    const result = toSafePaymentMethod(
      JSON.stringify({
        id: "pm_secret",
        type: "card",
        client_secret: "secret",
        billing_details: { email: "cardholder@example.com" },
        card: {
          brand: "visa",
          last4: "4242",
          exp_month: 12,
          exp_year: 2030,
          fingerprint: "fingerprint-secret",
        },
      }),
    );

    expect(result).toEqual({
      type: "card",
      brand: "visa",
      last4: "4242",
      expMonth: 12,
      expYear: 2030,
    });
    expect(result).not.toHaveProperty("client_secret");
    expect(result).not.toHaveProperty("billing_details");
    expect(result).not.toHaveProperty("id");
  });

  it("returns a minimal subscription DTO and hides internal fields", () => {
    const result = toSafeSubscriptionDetails({
      status: "active",
      currentPeriodStart: new Date("2026-01-01T00:00:00.000Z"),
      currentPeriodEnd: new Date("2026-02-01T00:00:00.000Z"),
      cancelAtPeriodEnd: null,
      paymentMethod: "MANUAL",
    });

    expect(result).toEqual({
      status: "active",
      currentPeriodStart: new Date("2026-01-01T00:00:00.000Z"),
      currentPeriodEnd: new Date("2026-02-01T00:00:00.000Z"),
      cancelAtPeriodEnd: null,
      paymentMethod: { type: "manual" },
    });
    expect(result).not.toHaveProperty("id");
    expect(result).not.toHaveProperty("priceId");
    expect(result).not.toHaveProperty("revocationReason");
  });

  it("rejects malformed or untrusted payment method JSON", () => {
    expect(toSafePaymentMethod("not-json")).toBeNull();
    expect(
      toSafePaymentMethod(
        JSON.stringify({ type: "card", card: { last4: "12345" } }),
      ),
    ).toEqual({
      type: "card",
      brand: null,
      last4: null,
      expMonth: null,
      expYear: null,
    });
  });
});
