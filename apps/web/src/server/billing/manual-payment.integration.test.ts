import { Plan, ProductModule } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "~/server/db";
import { createCatalogVersion } from "./plan-catalog";
import { confirmManualPayment } from "./manual-payment";
import {
  reconcileManualPaymentLifecycle,
  refundManualPayment,
} from "./manual-billing-lifecycle";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
} from "~/test/integration/helpers";

const describeIntegration = integrationEnabled ? describe : describe.skip;

describeIntegration("manual billing contingency", () => {
  afterAll(async () => closeIntegrationConnections());

  it("confirms once, activates only selected modules, and rejects a reference conflict", async () => {
    await resetDatabase();
    await createCatalogVersion(
      [
        {
          plan: Plan.FREE,
          monthlyPriceCents: 0,
          includedUnits: 3_000,
          unitPriceCents: 0,
        },
        {
          plan: Plan.BASIC,
          monthlyPriceCents: 1_500,
          includedUnits: 50_000,
          unitPriceCents: 1,
        },
      ],
      new Date("2026-01-01T00:00:00.000Z"),
    );
    const team = await createTeam({ name: "Manual billing team" });
    const start = new Date("2026-12-16T00:00:00.000Z");
    const end = new Date("2027-01-16T00:00:00.000Z");
    const input = {
      teamId: team.id,
      reference: "DZ23-PIX-20261216-001",
      amountCents: 1500,
      plan: Plan.BASIC,
      modules: [ProductModule.SEND, ProductModule.MAILBOX],
      periodStart: start,
      periodEnd: end,
    } as const;

    const first = await confirmManualPayment(input);
    const replay = await confirmManualPayment(input);
    expect(replay.id).toBe(first.id);
    await expect(db.manualPayment.count()).resolves.toBe(1);
    await expect(
      db.billingLedgerEntry.count({ where: { teamId: team.id } }),
    ).resolves.toBe(1);
    await expect(
      db.outboxEvent.count({
        where: { teamId: team.id, kind: "billing.payment_confirmed" },
      }),
    ).resolves.toBe(1);
    await expect(
      db.subscription.count({ where: { teamId: team.id } }),
    ).resolves.toBe(1);
    await expect(
      db.teamModuleEntitlement.findMany({
        where: { teamId: team.id },
        orderBy: { module: "asc" },
      }),
    ).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          module: ProductModule.SEND,
          enabled: true,
          stripePriceId: null,
        }),
        expect.objectContaining({
          module: ProductModule.FORWARD,
          enabled: false,
          stripePriceId: null,
        }),
        expect.objectContaining({
          module: ProductModule.MAILBOX,
          enabled: true,
          stripePriceId: null,
        }),
      ]),
    );
    await expect(
      db.auditLog.count({ where: { teamId: team.id } }),
    ).resolves.toBe(1);

    const concurrentInput = {
      ...input,
      reference: "DZ23-PIX-20261216-002",
    };
    const concurrent = await Promise.all([
      confirmManualPayment(concurrentInput),
      confirmManualPayment(concurrentInput),
    ]);
    expect(concurrent[0].id).toBe(concurrent[1].id);
    await expect(db.manualPayment.count()).resolves.toBe(2);
    await expect(
      db.billingLedgerEntry.count({ where: { teamId: team.id } }),
    ).resolves.toBe(2);
    await expect(
      db.outboxEvent.count({
        where: { teamId: team.id, kind: "billing.payment_confirmed" },
      }),
    ).resolves.toBe(2);
    await expect(
      db.auditLog.count({ where: { teamId: team.id } }),
    ).resolves.toBe(2);

    await expect(
      confirmManualPayment({ ...input, amountCents: 1501 }),
    ).rejects.toThrow("MANUAL_PAYMENT_REFERENCE_CONFLICT");
  });

  it("keeps grace access, suspends after seven days, renews, reactivates, and refunds", async () => {
    await resetDatabase();
    await createCatalogVersion(
      [
        {
          plan: Plan.FREE,
          monthlyPriceCents: 0,
          includedUnits: 3_000,
          unitPriceCents: 0,
        },
        {
          plan: Plan.BASIC,
          monthlyPriceCents: 1_500,
          includedUnits: 50_000,
          unitPriceCents: 1,
        },
      ],
      new Date("2026-01-01T00:00:00.000Z"),
    );
    const team = await createTeam({ name: "Manual lifecycle team" });
    await confirmManualPayment({
      teamId: team.id,
      reference: "DZ23-PIX-LIFE-001",
      amountCents: 1500,
      plan: Plan.BASIC,
      modules: [ProductModule.SEND],
      periodStart: new Date("2026-01-01T00:00:00.000Z"),
      periodEnd: new Date("2026-01-10T00:00:00.000Z"),
    });

    await expect(
      reconcileManualPaymentLifecycle({
        teamId: team.id,
        now: new Date("2026-01-15T00:00:00.000Z"),
      }),
    ).resolves.toMatchObject({ phase: "GRACE", entitled: true });
    await expect(
      db.team.findUnique({ where: { id: team.id } }),
    ).resolves.toMatchObject({
      isActive: true,
      plan: Plan.BASIC,
    });

    await expect(
      reconcileManualPaymentLifecycle({
        teamId: team.id,
        now: new Date("2026-01-18T00:00:00.000Z"),
      }),
    ).resolves.toMatchObject({ phase: "SUSPENDED", entitled: false });
    await expect(
      db.team.findUnique({ where: { id: team.id } }),
    ).resolves.toMatchObject({
      isActive: false,
      plan: Plan.FREE,
    });
    await expect(
      db.teamModuleEntitlement.findUnique({
        where: {
          teamId_module: { teamId: team.id, module: ProductModule.SEND },
        },
      }),
    ).resolves.toMatchObject({ enabled: false });

    await confirmManualPayment({
      teamId: team.id,
      reference: "DZ23-PIX-LIFE-002",
      amountCents: 1500,
      plan: Plan.BASIC,
      modules: [ProductModule.SEND],
      periodStart: new Date("2026-02-01T00:00:00.000Z"),
      periodEnd: new Date("2026-03-01T00:00:00.000Z"),
    });
    await expect(
      reconcileManualPaymentLifecycle({
        teamId: team.id,
        now: new Date("2026-02-02T00:00:00.000Z"),
      }),
    ).resolves.toMatchObject({ phase: "ACTIVE", entitled: true });

    await expect(
      refundManualPayment({
        reference: "DZ23-PIX-LIFE-002",
        reason: "Pagamento compensatório de teste",
        now: new Date("2026-02-03T00:00:00.000Z"),
      }),
    ).resolves.toMatchObject({ status: "REFUNDED" });
    await expect(
      db.team.findUnique({ where: { id: team.id } }),
    ).resolves.toMatchObject({
      isActive: false,
      plan: Plan.FREE,
    });
    await expect(
      db.billingLedgerEntry.findMany({
        where: { teamId: team.id },
        orderBy: { createdAt: "asc" },
        select: { kind: true, amountCents: true, idempotencyKey: true },
      }),
    ).resolves.toEqual([
      expect.objectContaining({
        kind: "payment_confirmed",
        amountCents: 1500,
        idempotencyKey: "manual:DZ23-PIX-LIFE-001",
      }),
      expect.objectContaining({
        kind: "payment_confirmed",
        amountCents: 1500,
        idempotencyKey: "manual:DZ23-PIX-LIFE-002",
      }),
      expect.objectContaining({
        kind: "payment_refunded",
        amountCents: -1500,
        idempotencyKey: "refund:manual:DZ23-PIX-LIFE-002",
      }),
    ]);
    await expect(
      db.outboxEvent.count({
        where: { teamId: team.id, kind: "billing.payment_refunded" },
      }),
    ).resolves.toBe(1);
    await expect(
      db.auditLog.count({ where: { teamId: team.id } }),
    ).resolves.toBe(6);
    const auditRows = await db.auditLog.findMany({
      where: { teamId: team.id },
      orderBy: { sequence: "asc" },
      select: { action: true, createdAt: true, before: true, after: true },
    });
    expect(auditRows.map((row) => row.action)).toEqual([
      "MANUAL_PAYMENT_CONFIRMED",
      "MANUAL_BILLING_GRACE",
      "MANUAL_BILLING_SUSPENDED",
      "MANUAL_PAYMENT_CONFIRMED",
      "MANUAL_BILLING_ACTIVE",
      "MANUAL_PAYMENT_REFUNDED",
    ]);
    expect(
      auditRows
        .filter((row) => row.action.startsWith("MANUAL_BILLING_"))
        .every((row) => row.before && row.after),
    ).toBe(true);
    expect(
      auditRows.find((row) => row.action === "MANUAL_PAYMENT_REFUNDED"),
    ).toMatchObject({
      createdAt: new Date("2026-02-03T00:00:00.000Z"),
      before: { status: "CONFIRMED", refundedAt: null },
      after: { status: "REFUNDED", refundedAt: "2026-02-03T00:00:00.000Z" },
    });
  });

  it("onboards each module independently and the complete three-module package", async () => {
    await resetDatabase();
    await createCatalogVersion(
      [
        {
          plan: Plan.FREE,
          monthlyPriceCents: 0,
          includedUnits: 3_000,
          unitPriceCents: 0,
        },
        {
          plan: Plan.BASIC,
          monthlyPriceCents: 1_500,
          includedUnits: 50_000,
          unitPriceCents: 1,
        },
      ],
      new Date("2026-01-01T00:00:00.000Z"),
    );

    const moduleSets: readonly (readonly ProductModule[])[] = [
      [ProductModule.SEND],
      [ProductModule.FORWARD],
      [ProductModule.MAILBOX],
      [ProductModule.SEND, ProductModule.FORWARD, ProductModule.MAILBOX],
    ];

    for (const [index, modules] of moduleSets.entries()) {
      const team = await createTeam({ name: `Catalog onboarding ${index}` });
      await confirmManualPayment({
        teamId: team.id,
        reference: `DZ23-ONBOARD-${index + 1}`,
        amountCents: 1_500,
        plan: Plan.BASIC,
        modules,
        periodStart: new Date("2026-12-20T00:00:00.000Z"),
        periodEnd: new Date("2027-01-20T00:00:00.000Z"),
      });

      const entitlements = await db.teamModuleEntitlement.findMany({
        where: { teamId: team.id },
      });
      expect(
        Object.fromEntries(
          entitlements.map((row) => [row.module, row.enabled]),
        ),
      ).toEqual({
        SEND: modules.includes(ProductModule.SEND),
        FORWARD: modules.includes(ProductModule.FORWARD),
        MAILBOX: modules.includes(ProductModule.MAILBOX),
      });
    }
  });
});
