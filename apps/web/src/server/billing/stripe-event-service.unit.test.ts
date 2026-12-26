import { beforeEach, describe, expect, it, vi } from "vitest";

const updateMany = vi.hoisted(() => vi.fn());

vi.mock("~/server/db", () => ({
  db: { stripeEvent: { updateMany } },
}));

import { failStripeEvent } from "./stripe-event-service";

describe("Stripe event failure persistence", () => {
  beforeEach(() => updateMany.mockReset());

  it("does not persist sensitive values from provider errors", async () => {
    await failStripeEvent(
      "evt_1",
      new Error(
        "charge failed for alice@example.com card 4111 1111 1111 1111 " +
          "Authorization: Bearer provider-secret",
      ),
    );

    const data = updateMany.mock.calls[0]?.[0]?.data;
    expect(data).toMatchObject({ status: "FAILED" });
    expect(data.lastError).not.toContain("alice@example.com");
    expect(data.lastError).not.toContain("4111 1111 1111 1111");
    expect(data.lastError).not.toContain("provider-secret");
    expect(data.lastError).toContain("[REDACTED_EMAIL]");
    expect(data.lastError).toContain("[REDACTED_CARD]");
    expect(data.lastError).toContain("Authorization: [REDACTED]");
  });
});
