import { beforeEach, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";

const stripeForSignatureTests = new Stripe("sk_test_dz23_webhook_tests");

const { state } = vi.hoisted(() => ({
  state: {
    signature: null as string | null,
    webhookSecret: undefined as string | undefined,
    constructedEvent: null as {
      id: string;
      type: string;
      created?: number;
      data: {
        object: {
          customer: string;
          id?: string;
          amount_paid?: number;
          currency?: string;
        };
      };
    } | null,
    useRealSignatureVerification: false,
    claimed: true,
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
      constructEvent: vi.fn((payload, signature, secret) => {
        if (state.useRealSignatureVerification) {
          return stripeForSignatureTests.webhooks.constructEvent(
            payload as string,
            signature as string,
            secret as string,
          );
        }
        return state.constructedEvent;
      }),
    },
  })),
  syncStripeData: vi.fn(),
}));

vi.mock("~/server/billing/stripe-event-service", () => ({
  claimStripeEvent: vi.fn(async () => state.claimed),
  completeStripeEvent: vi.fn(async () => undefined),
  failStripeEvent: vi.fn(async () => undefined),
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
import {
  claimStripeEvent,
  completeStripeEvent,
} from "~/server/billing/stripe-event-service";

describe("stripe webhook route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.signature = null;
    state.webhookSecret = undefined;
    state.constructedEvent = null;
    state.useRealSignatureVerification = false;
    state.claimed = true;
  });

  it("rejects an invalid Stripe signature before claiming or syncing", async () => {
    state.signature = "t=1797681600,v1=not-a-valid-signature";
    state.webhookSecret = "whsec_test";
    state.useRealSignatureVerification = true;
    const errorLog = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    const response = await POST(
      new Request("http://localhost", {
        method: "POST",
        body: JSON.stringify({ type: "invoice.payment_succeeded" }),
      }),
    );

    expect(response.status).toBe(400);
    expect(claimStripeEvent).not.toHaveBeenCalled();
    expect(syncStripeData).not.toHaveBeenCalled();
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain(
      "not-a-valid-signature",
    );
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain(
      "invoice.payment_succeeded",
    );
    errorLog.mockRestore();
  });

  it("accepts only a cryptographically valid Stripe signature", async () => {
    const payload = JSON.stringify({
      id: "evt_crypto_valid",
      object: "event",
      created: 1_797_681_600,
      data: {
        object: {
          customer: "cus_test",
          id: "in_test",
          amount_paid: 1500,
          currency: "brl",
        },
      },
      livemode: false,
      pending_webhooks: 1,
      type: "invoice.payment_succeeded",
    });
    const secret = "whsec_test";
    const signedAt = Math.floor(Date.now() / 1000);
    state.signature = stripeForSignatureTests.webhooks.generateTestHeaderString(
      {
        payload,
        secret,
        timestamp: signedAt,
      },
    );
    state.webhookSecret = secret;
    state.useRealSignatureVerification = true;

    const response = await POST(
      new Request("http://localhost", { method: "POST", body: payload }),
    );

    expect(response.status).toBe(200);
    expect(claimStripeEvent).toHaveBeenCalledWith({
      eventId: "evt_crypto_valid",
      eventType: "invoice.payment_succeeded",
      customerId: "cus_test",
      providerCreatedAt: new Date(1_797_681_600 * 1000),
    });
    expect(syncStripeData).toHaveBeenCalledWith("cus_test", {
      eventId: "evt_crypto_valid",
      eventType: "invoice.payment_succeeded",
      sourceId: "in_test",
      amountCents: 1500,
      currency: "brl",
    });
  });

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
      id: "evt_unsupported",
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
      id: "evt_supported",
      type: "invoice.payment_succeeded",
      created: 1_797_681_600,
      data: {
        object: {
          customer: "cus_test",
          id: "in_test",
          amount_paid: 1500,
          currency: "brl",
        },
      },
    };

    const response = await POST(
      new Request("http://localhost", { method: "POST", body: "{}" }),
    );

    expect(response.status).toBe(200);
    await expect(response.text()).resolves.toBe("OK");
    expect(syncStripeData).toHaveBeenCalledWith("cus_test", {
      eventId: "evt_supported",
      eventType: "invoice.payment_succeeded",
      sourceId: "in_test",
      amountCents: 1500,
      currency: "brl",
    });
    expect(claimStripeEvent).toHaveBeenCalledWith({
      eventId: "evt_supported",
      eventType: "invoice.payment_succeeded",
      customerId: "cus_test",
      providerCreatedAt: new Date(1_797_681_600 * 1000),
    });
    expect(completeStripeEvent).toHaveBeenCalledWith("evt_supported");
  });

  it("acknowledges a duplicate event without syncing billing again", async () => {
    state.signature = "test-signature";
    state.webhookSecret = "whsec_test";
    state.claimed = false;
    state.constructedEvent = {
      id: "evt_duplicate",
      type: "invoice.payment_succeeded",
      data: { object: { customer: "cus_test" } },
    };

    const response = await POST(
      new Request("http://localhost", { method: "POST", body: "{}" }),
    );

    expect(response.status).toBe(200);
    expect(syncStripeData).not.toHaveBeenCalled();
  });

  it("marks a refunded Stripe charge as non-entitled billing state", async () => {
    state.signature = "test-signature";
    state.webhookSecret = "whsec_test";
    state.constructedEvent = {
      id: "evt_refunded",
      type: "charge.refunded",
      data: {
        object: {
          customer: "cus_test",
          id: "ch_refunded",
          amount_refunded: 1500,
          currency: "brl",
        } as unknown as { customer: string; id: string },
      },
    };

    const response = await POST(
      new Request("http://localhost", { method: "POST", body: "{}" }),
    );

    expect(response.status).toBe(200);
    expect(syncStripeData).toHaveBeenCalledWith("cus_test", undefined, {
      refunded: true,
      revoked: true,
      refund: {
        refundId: "evt_refunded",
        sourceId: "ch_refunded",
        amountCents: 1500,
        currency: "brl",
      },
    });
    expect(completeStripeEvent).toHaveBeenCalledWith("evt_refunded");
  });
});
