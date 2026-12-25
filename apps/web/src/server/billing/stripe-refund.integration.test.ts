import { Plan, ProductModule } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "~/server/db";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
} from "~/test/integration/helpers";

import { revokeTeamBillingAccess } from "./payments";
import { hasModuleEntitlement } from "./module-entitlements";

const describeIntegration = integrationEnabled ? describe : describe.skip;

describeIntegration("Stripe refund entitlement revocation", () => {
  afterAll(async () => closeIntegrationConnections());

  it("revokes access durably and records the refund facts", async () => {
    await resetDatabase();

    const team = await createTeam({
      name: "Stripe refund integration team",
      plan: Plan.BASIC,
      isActive: true,
      stripeCustomerId: `cus_refund_${Date.now()}`,
    });
    const subscriptionId = `sub_refund_${Date.now()}`;

    await db.subscription.create({
      data: {
        id: subscriptionId,
        teamId: team.id,
        status: "active",
        priceId: "price_send",
        priceIds: ["price_send"],
        currentPeriodStart: new Date("2026-12-01T00:00:00.000Z"),
        currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
      },
    });
    await db.teamModuleEntitlement.updateMany({
      where: { teamId: team.id },
      data: { enabled: true, stripePriceId: "price_seeded" },
    });

    const refundedAt = new Date("2026-12-25T20:00:00.000Z");
    await revokeTeamBillingAccess(
      team.id,
      {
        refunded: true,
        now: refundedAt,
        refund: {
          refundId: "evt_refund_integration",
          sourceId: "ch_refund_integration",
          amountCents: 1500,
          currency: "brl",
        },
      },
      team.stripeCustomerId!,
    );

    await expect(
      db.team.findUnique({ where: { id: team.id } }),
    ).resolves.toMatchObject({
      plan: Plan.FREE,
      isActive: false,
    });
    await expect(
      db.subscription.findUnique({ where: { id: subscriptionId } }),
    ).resolves.toMatchObject({
      status: "canceled",
      revokedAt: refundedAt,
      revocationReason: "STRIPE_REFUND",
    });
    await expect(
      db.teamModuleEntitlement.findMany({ where: { teamId: team.id } }),
    ).resolves.toEqual(
      expect.arrayContaining(
        Object.values(ProductModule).map((module) =>
          expect.objectContaining({ module, enabled: false }),
        ),
      ),
    );
    for (const productModule of Object.values(ProductModule)) {
      await expect(hasModuleEntitlement(team.id, productModule)).resolves.toBe(
        false,
      );
    }
    await expect(
      db.billingLedgerEntry.findUnique({
        where: {
          teamId_idempotencyKey: {
            teamId: team.id,
            idempotencyKey: "refund:stripe:evt_refund_integration",
          },
        },
      }),
    ).resolves.toMatchObject({
      amountCents: -1500,
      currency: "BRL",
      kind: "payment_refunded",
    });
    await expect(
      db.outboxEvent.findUnique({
        where: {
          teamId_idempotencyKey: {
            teamId: team.id,
            idempotencyKey: "billing:refund:stripe:evt_refund_integration",
          },
        },
      }),
    ).resolves.toMatchObject({ kind: "billing.payment_refunded" });
    await expect(
      db.auditLog.findFirst({
        where: { teamId: team.id, action: "STRIPE_REFUND" },
      }),
    ).resolves.toMatchObject({
      resourceType: "Team",
      resourceId: String(team.id),
    });
  });
});
