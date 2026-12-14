import { describe, expect, it, vi } from "vitest";

const { state } = vi.hoisted(() => ({
  state: {
    signature: null as string | null,
    webhookSecret: undefined as string | undefined,
    constructedEvent: null as {
      type: string;
      data: { object: { customer: string } };
    } | null,
  },
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => {
    const headers = new Headers();
    if (state.signature) {
      headers.set("Stripe-Signature", state.signature);
    }
    return headers;
  }),
}));

vi.mock("~/server/billing/payments", () => ({
  getStripe: vi.fn(() => ({
    webhooks: {
      constructEvent: vi.fn(() => state.constructedEvent),
    },
  })),
  syncStripeData: vi.fn(),
}));

vi.mock("~/env", () => ({
  env: {
    get STRIPE_WEBHOOK_SECRET() {
      return state.webhookSecret;
    },
  },
}));

import { POST } from "~/app/api/webhook/stripe/route";
import { syncStripeData } from "~/server/billing/payments";

describe("stripe webhook route", () => {
  it("returns 400 when signature header is missing", async () => {
    state.signature = null;

    const response = await POST(
      new Request("http://localhost", { method: "POST" }),
    );

    expect(response.status).toBe(400);
    await expect(response.text()).resolves.toBe("No signature");
  });

  it("returns 400 when webhook secret is not configured", async () => {
    state.signature = "test-signature";

    const response = await POST(
      new Request("http://localhost", {
        method: "POST",
        body: "{}",
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.text()).resolves.toBe("No webhook secret");
  });

  it("acknowledges unsupported signed events without syncing billing", async () => {
    state.signature = "test-signature";
    state.webhookSecret = "whsec_test";
    state.constructedEvent = {
      type: "customer.created",
      data: { object: { customer: "cus_test" } },
    };

    const response = await POST(
      new Request("http://localhost", { method: "POST", body: "{}" }),
    );

    expect(response.status).toBe(200);
    await expect(response.text()).resolves.toBe("OK");
    expect(syncStripeData).not.toHaveBeenCalled();
  });

  it("syncs a signed supported event for its Stripe customer", async () => {
    state.signature = "test-signature";
    state.webhookSecret = "whsec_test";
    state.constructedEvent = {
      type: "invoice.payment_succeeded",
      data: { object: { customer: "cus_test" } },
    };

    const response = await POST(
      new Request("http://localhost", { method: "POST", body: "{}" }),
    );

    expect(response.status).toBe(200);
    await expect(response.text()).resolves.toBe("OK");
    expect(syncStripeData).toHaveBeenCalledWith("cus_test");
  });
});
