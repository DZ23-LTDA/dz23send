import { ProductModule } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  envState,
  dbState,
  stripeState,
  teamServiceState,
  auditState,
  mailerState,
} = vi.hoisted(() => ({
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
    subscription: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
    team: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    teamModuleEntitlement: {
      upsert: vi.fn(),
    },
    billingLedgerEntry: {
      upsert: vi.fn(),
    },
    outboxEvent: {
      upsert: vi.fn(),
    },
    planCatalogVersion: {
      findFirstOrThrow: vi.fn().mockResolvedValue({ id: "catalog-v1" }),
    },
    $transaction: vi.fn(),
  },
  stripeState: {
    sessionsCreate: vi.fn(),
    subscriptionsList: vi.fn(),
    customersCreate: vi.fn(),
  },
  teamServiceState: {
    updateTeam: vi.fn(),
    refreshTeamCache: vi.fn(),
  },
  auditState: {
    appendAuditLog: vi.fn(),
  },
  mailerState: {
    sendSubscriptionConfirmationEmail: vi.fn(),
  },
}));

vi.mock("~/env", () => ({ env: envState }));
vi.mock("~/server/db", () => ({ db: dbState }));
vi.mock("~/server/service/team-service", () => ({
  TeamService: teamServiceState,
}));
vi.mock("~/server/mailer", () => ({
  sendSubscriptionConfirmationEmail:
    mailerState.sendSubscriptionConfirmationEmail,
}));
vi.mock("~/server/logger/log", () => ({
  logger: { error: vi.fn() },
}));
vi.mock("~/server/service/audit-log", () => ({
  appendAuditLog: auditState.appendAuditLog,
}));
vi.mock("stripe", () => ({
  default: class MockStripe {
    checkout = {
      sessions: {
        create: stripeState.sessionsCreate,
      },
    };
    subscriptions = {
      list: stripeState.subscriptionsList,
    };
    customers = {
      create: stripeState.customersCreate,
    };
  },
}));

import { createCheckoutSessionForTeam, syncStripeData } from "./payments";

describe("createCheckoutSessionForTeam", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    envState.STRIPE_FORWARD_PRICE_ID = "price_forward";
    dbState.$transaction.mockImplementation(async (operation: unknown) =>
      typeof operation === "function"
        ? operation(dbState)
        : Promise.all(operation as Promise<unknown>[]),
    );
  });

  it("does not invoke the email path when Stripe is unavailable", async () => {
    dbState.team.findUnique.mockResolvedValue({
      id: 23,
      isActive: true,
      plan: "BASIC",
      stripeCustomerId: "cus_unavailable",
    });
    stripeState.subscriptionsList.mockRejectedValue(
      new Error("Stripe API unavailable"),
    );

    await expect(syncStripeData("cus_unavailable")).rejects.toThrow(
      "Stripe API unavailable",
    );
    expect(
      mailerState.sendSubscriptionConfirmationEmail,
    ).not.toHaveBeenCalled();
    expect(dbState.$transaction).not.toHaveBeenCalled();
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
      expect.objectContaining({
        idempotencyKey: expect.stringContaining("checkout-team-23-forward-"),
      }),
    );
  });

  it("passes the caller idempotency key to Stripe checkout", async () => {
    dbState.team.findUnique.mockResolvedValue({
      id: 23,
      isActive: false,
      plan: "FREE",
      stripeCustomerId: "cus_test",
    });
    stripeState.sessionsCreate.mockResolvedValue({ id: "cs_retryable" });

    await createCheckoutSessionForTeam(23, [ProductModule.FORWARD], {
      idempotencyKey: "checkout-request-123",
    });

    expect(stripeState.sessionsCreate).toHaveBeenCalledWith(
      expect.any(Object),
      { idempotencyKey: "checkout-request-123" },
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
      expect.objectContaining({
        idempotencyKey: expect.stringContaining(
          "checkout-team-23-send-mailbox-",
        ),
      }),
    );
  });

  it("creates the complete package with one line per module and one Send usage line", async () => {
    dbState.team.findUnique.mockResolvedValue({
      id: 23,
      isActive: false,
      plan: "FREE",
      stripeCustomerId: "cus_test",
    });
    stripeState.sessionsCreate.mockResolvedValue({ id: "cs_complete" });

    await createCheckoutSessionForTeam(23, [
      ProductModule.SEND,
      ProductModule.FORWARD,
      ProductModule.MAILBOX,
      ProductModule.SEND,
    ]);

    expect(stripeState.sessionsCreate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        line_items: [
          { price: "price_send", quantity: 1 },
          { price: "price_forward", quantity: 1 },
          { price: "price_mailbox", quantity: 1 },
          { price: "price_usage", quantity: 1 },
        ],
        metadata: { teamId: 23, modules: "SEND,FORWARD,MAILBOX" },
      }),
      expect.objectContaining({
        idempotencyKey: expect.stringContaining(
          "checkout-team-23-send-forward-mailbox-",
        ),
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

  it("does not create a Stripe customer when catalog validation fails", async () => {
    envState.STRIPE_FORWARD_PRICE_ID = undefined;
    dbState.team.findUnique.mockResolvedValue({
      id: 23,
      isActive: false,
      plan: "FREE",
      stripeCustomerId: null,
    });

    await expect(
      createCheckoutSessionForTeam(23, [ProductModule.FORWARD]),
    ).rejects.toThrow("Stripe price is not configured for FORWARD");

    expect(stripeState.customersCreate).not.toHaveBeenCalled();
    expect(teamServiceState.updateTeam).not.toHaveBeenCalled();
  });

  it("syncs independent entitlements from the Stripe subscription prices", async () => {
    envState.STRIPE_BASIC_PRICE_ID = "price_send";
    dbState.team.findUnique.mockResolvedValue({
      id: 23,
      isActive: true,
      plan: "BASIC",
    });
    dbState.subscription.findUnique.mockResolvedValue({
      status: "active",
      priceIds: ["price_send", "price_forward"],
      currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
    });
    dbState.subscription.upsert.mockResolvedValue({});
    dbState.team.update.mockResolvedValue({});
    dbState.teamModuleEntitlement.upsert.mockResolvedValue({});
    stripeState.subscriptionsList.mockResolvedValue({
      data: [
        {
          id: "sub_test",
          status: "active",
          cancel_at: null,
          default_payment_method: null,
          items: {
            data: [
              {
                price: { id: "price_send" },
                current_period_end: 1_800_000_000,
                current_period_start: 1_799_000_000,
              },
              { price: { id: "price_forward" } },
            ],
          },
        },
      ],
    });

    await syncStripeData("cus_test");

    expect(dbState.teamModuleEntitlement.upsert).toHaveBeenCalledTimes(3);
    expect(dbState.teamModuleEntitlement.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          teamId_module: { teamId: 23, module: ProductModule.SEND },
        },
        update: expect.objectContaining({
          enabled: true,
          stripePriceId: "price_send",
        }),
      }),
    );
    expect(dbState.teamModuleEntitlement.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          teamId_module: { teamId: 23, module: ProductModule.FORWARD },
        },
        update: expect.objectContaining({
          enabled: true,
          stripePriceId: "price_forward",
        }),
      }),
    );
    expect(dbState.teamModuleEntitlement.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          teamId_module: { teamId: 23, module: ProductModule.MAILBOX },
        },
        update: expect.objectContaining({
          enabled: false,
          stripePriceId: "price_mailbox",
        }),
      }),
    );
  });

  it("audits a renewal when an active period advances", async () => {
    envState.STRIPE_BASIC_PRICE_ID = "price_send";
    dbState.team.findUnique.mockResolvedValue({
      id: 23,
      isActive: true,
      plan: "BASIC",
    });
    dbState.subscription.findUnique.mockResolvedValue({
      status: "active",
      priceIds: ["price_send"],
      currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
    });
    dbState.subscription.upsert.mockResolvedValue({});
    dbState.team.update.mockResolvedValue({});
    dbState.teamModuleEntitlement.upsert.mockResolvedValue({});
    stripeState.subscriptionsList.mockResolvedValue({
      data: [
        {
          id: "sub_renewed",
          status: "active",
          cancel_at: null,
          default_payment_method: null,
          items: {
            data: [
              {
                price: { id: "price_send" },
                current_period_end: 1_803_000_000,
                current_period_start: 1_800_000_000,
              },
            ],
          },
        },
      ],
    });

    const now = new Date("2027-01-02T00:00:00.000Z");
    await syncStripeData("cus_test", undefined, { now });

    expect(auditState.appendAuditLog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: "STRIPE_BILLING_RENEWED",
        createdAt: now,
      }),
    );
  });

  it("reactivates entitlements after a suspended subscription becomes active", async () => {
    dbState.team.findUnique.mockResolvedValue({
      id: 23,
      isActive: false,
      plan: "FREE",
    });
    dbState.subscription.findUnique.mockResolvedValue({
      status: "past_due",
      priceIds: ["price_send"],
      currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
      revokedAt: null,
      revocationReason: null,
    });
    dbState.subscription.upsert.mockResolvedValue({});
    dbState.team.update.mockResolvedValue({});
    dbState.teamModuleEntitlement.upsert.mockResolvedValue({});
    stripeState.subscriptionsList.mockResolvedValue({
      data: [
        {
          id: "sub_reactivated",
          status: "active",
          cancel_at: null,
          default_payment_method: null,
          items: {
            data: [
              {
                price: { id: "price_send" },
                current_period_end: 1_803_000_000,
                current_period_start: 1_800_000_000,
              },
            ],
          },
        },
      ],
    });

    const now = new Date("2027-01-02T00:00:00.000Z");
    await syncStripeData("cus_test", undefined, { now });

    expect(dbState.team.update).toHaveBeenCalledWith({
      where: { id: 23 },
      data: { plan: "BASIC", isActive: true },
    });
    expect(dbState.teamModuleEntitlement.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          teamId_module: { teamId: 23, module: ProductModule.SEND },
        },
        update: expect.objectContaining({ enabled: true }),
      }),
    );
    expect(auditState.appendAuditLog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: "STRIPE_BILLING_ACTIVE",
        createdAt: now,
      }),
    );
  });

  it("keeps a refunded subscription revoked when Stripe later reports it active", async () => {
    dbState.team.findUnique.mockResolvedValue({
      id: 23,
      isActive: false,
      plan: "FREE",
    });
    dbState.subscription.findUnique.mockResolvedValue({
      status: "active",
      priceIds: ["price_send"],
      currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
      revokedAt: new Date("2027-01-01T12:00:00.000Z"),
      revocationReason: "STRIPE_REFUND",
    });
    dbState.subscription.upsert.mockResolvedValue({});
    dbState.team.update.mockResolvedValue({});
    dbState.teamModuleEntitlement.upsert.mockResolvedValue({});
    stripeState.subscriptionsList.mockResolvedValue({
      data: [
        {
          id: "sub_refund_sticky",
          status: "active",
          cancel_at: null,
          default_payment_method: null,
          items: {
            data: [
              {
                price: { id: "price_send" },
                current_period_end: 1_803_000_000,
                current_period_start: 1_800_000_000,
              },
            ],
          },
        },
      ],
    });

    await syncStripeData("cus_test", undefined, {
      now: new Date("2027-01-03T00:00:00.000Z"),
    });

    expect(dbState.team.update).toHaveBeenCalledWith({
      where: { id: 23 },
      data: { plan: "FREE", isActive: false },
    });
    expect(dbState.teamModuleEntitlement.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          teamId_module: { teamId: 23, module: ProductModule.SEND },
        },
        update: expect.objectContaining({ enabled: false }),
      }),
    );
  });

  it("revokes entitlements and audits a Stripe refund", async () => {
    dbState.team.findUnique.mockResolvedValue({
      id: 23,
      isActive: true,
      plan: "BASIC",
    });
    dbState.subscription.findUnique.mockResolvedValue({
      status: "active",
      priceIds: ["price_send"],
      currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
    });
    dbState.subscription.upsert.mockResolvedValue({});
    dbState.team.update.mockResolvedValue({});
    dbState.teamModuleEntitlement.upsert.mockResolvedValue({});
    stripeState.subscriptionsList.mockResolvedValue({
      data: [
        {
          id: "sub_refunded",
          status: "active",
          cancel_at: null,
          default_payment_method: null,
          items: {
            data: [
              {
                price: { id: "price_send" },
                current_period_end: 1_800_000_000,
                current_period_start: 1_799_000_000,
              },
            ],
          },
        },
      ],
    });

    const now = new Date("2027-01-03T00:00:00.000Z");
    await syncStripeData("cus_test", undefined, {
      now,
      refunded: true,
      refund: {
        refundId: "evt_refunded",
        sourceId: "ch_refunded",
        amountCents: 1500,
        currency: "brl",
      },
    });

    expect(dbState.team.update).toHaveBeenCalledWith({
      where: { id: 23 },
      data: { plan: "FREE", isActive: false },
    });
    expect(auditState.appendAuditLog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: "STRIPE_BILLING_REFUNDED",
        createdAt: now,
      }),
    );
    expect(dbState.billingLedgerEntry.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          source: "STRIPE",
          sourceId: "ch_refunded",
          kind: "payment_refunded",
          amountCents: -1500,
          currency: "BRL",
        }),
      }),
    );
    expect(dbState.outboxEvent.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          kind: "billing.payment_refunded",
          payload: expect.objectContaining({ amountCents: -1500 }),
        }),
      }),
    );
  });
});
