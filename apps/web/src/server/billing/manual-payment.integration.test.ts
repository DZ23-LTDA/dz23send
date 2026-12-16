import { Plan, ProductModule } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "~/server/db";
import { createCatalogVersion } from "./plan-catalog";
import { confirmManualPayment } from "./manual-payment";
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
        { plan: Plan.FREE, monthlyPriceCents: 0, includedUnits: 3_000, unitPriceCents: 0 },
        { plan: Plan.BASIC, monthlyPriceCents: 1_500, includedUnits: 50_000, unitPriceCents: 1 },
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
    await expect(db.subscription.count({ where: { teamId: team.id } })).resolves.toBe(1);
    await expect(
      db.teamModuleEntitlement.findMany({ where: { teamId: team.id }, orderBy: { module: "asc" } }),
    ).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ module: ProductModule.SEND, enabled: true, stripePriceId: null }),
        expect.objectContaining({ module: ProductModule.FORWARD, enabled: false, stripePriceId: null }),
        expect.objectContaining({ module: ProductModule.MAILBOX, enabled: true, stripePriceId: null }),
      ]),
    );
    await expect(db.auditLog.count({ where: { teamId: team.id } })).resolves.toBe(1);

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
    await expect(db.auditLog.count({ where: { teamId: team.id } })).resolves.toBe(2);

    await expect(
      confirmManualPayment({ ...input, amountCents: 1501 }),
    ).rejects.toThrow("MANUAL_PAYMENT_REFERENCE_CONFLICT");
  });
});
