import { ProductModule } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { envState, dbState, stripeState } = vi.hoisted(() => ({
  envState: {
    STRIPE_SECRET_KEY: "stripe-test-key",
    STRIPE_SEND_PRICE_ID: "price_send",
    STRIPE_FORWARD_PRICE_ID: "price_forward" as string | undefined,
    STRIPE_MAILBOX_PRICE_ID: "price_mailbox",
    STRIPE_BASIC_PRICE_ID: undefined as string | undefined,
    STRIPE_BASIC_USAGE_PRICE_ID: "price_usage",
    NEXTAUTH_URL: "http://localhost:3000",
  },
  dbState: {
    team: {
      findUnique: vi.fn(),
    },
  },
  stripeState: {
    sessionsCreate: vi.fn(),
  },
}));

vi.mock("~/env", () => ({ env: envState }));
vi.mock("~/server/db", () => ({ db: dbState }));
vi.mock("~/server/service/team-service", () => ({
  TeamService: {
    updateTeam: vi.fn(),
  },
}));
vi.mock("~/server/mailer", () => ({
  sendSubscriptionConfirmationEmail: vi.fn(),
}));
vi.mock("~/server/logger/log", () => ({
  logger: { error: vi.fn() },
}));
vi.mock("stripe", () => ({
  default: class MockStripe {
    checkout = {
      sessions: {
        create: stripeState.sessionsCreate,
      },
    };
  },
}));

import { createCheckoutSessionForTeam } from "./payments";

describe("createCheckoutSessionForTeam", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    envState.STRIPE_FORWARD_PRICE_ID = "price_forward";
  });

  it("creates independent Forward checkout without Send usage", async () => {
    dbState.team.findUnique.mockResolvedValue({
      id: 23,
      isActive: false,
      plan: "FREE",
      stripeCustomerId: "cus_test",
    });
    stripeState.sessionsCreate.mockResolvedValue({ id: "cs_forward" });

    await expect(
      createCheckoutSessionForTeam(23, [ProductModule.FORWARD]),
    ).resolves.toMatchObject({ id: "cs_forward" });

    expect(stripeState.sessionsCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [{ price: "price_forward", quantity: 1 }],
        metadata: { teamId: 23, modules: "FORWARD" },
      }),
    );
  });

  it("adds usage only when Send is selected and deduplicates modules", async () => {
    dbState.team.findUnique.mockResolvedValue({
      id: 23,
      isActive: false,
      plan: "FREE",
      stripeCustomerId: "cus_test",
    });
    stripeState.sessionsCreate.mockResolvedValue({ id: "cs_suite" });

    await createCheckoutSessionForTeam(23, [
      ProductModule.SEND,
      ProductModule.MAILBOX,
      ProductModule.SEND,
    ]);

    expect(stripeState.sessionsCreate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        line_items: [
          { price: "price_send", quantity: 1 },
          { price: "price_mailbox", quantity: 1 },
          { price: "price_usage", quantity: 1 },
        ],
        metadata: { teamId: 23, modules: "SEND,MAILBOX" },
      }),
    );
  });

  it("fails closed when a requested module has no configured price", async () => {
    envState.STRIPE_FORWARD_PRICE_ID = undefined;

    dbState.team.findUnique.mockResolvedValue({
      id: 23,
      isActive: false,
      plan: "FREE",
      stripeCustomerId: "cus_test",
    });

    await expect(
      createCheckoutSessionForTeam(23, [ProductModule.FORWARD]),
    ).rejects.toThrow("Stripe price is not configured for FORWARD");
    expect(stripeState.sessionsCreate).not.toHaveBeenCalled();
  });
});
