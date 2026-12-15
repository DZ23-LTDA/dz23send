import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "~/server/db";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
} from "~/test/integration/helpers";
import {
  claimStripeEvent,
  completeStripeEvent,
  failStripeEvent,
} from "./stripe-event-service";

const describeIntegration = integrationEnabled ? describe : describe.skip;

describeIntegration("Stripe event persistence", () => {
  beforeEach(async () => resetDatabase());
  afterAll(async () => closeIntegrationConnections());

  it("deduplicates completed events and permits retry after failure", async () => {
    const eventId = `evt_${Date.now()}`;

    expect(await claimStripeEvent({ eventId, eventType: "invoice.paid" })).toBe(
      true,
    );
    expect(await claimStripeEvent({ eventId, eventType: "invoice.paid" })).toBe(
      false,
    );
    await failStripeEvent(eventId, new Error("temporary Stripe sync failure"));
    expect(await claimStripeEvent({ eventId, eventType: "invoice.paid" })).toBe(
      true,
    );
    await completeStripeEvent(eventId);
    expect(await claimStripeEvent({ eventId, eventType: "invoice.paid" })).toBe(
      false,
    );

    await expect(
      db.stripeEvent.findUnique({ where: { eventId } }),
    ).resolves.toMatchObject({
      eventId,
      status: "PROCESSED",
      lastError: null,
    });
  });
});
