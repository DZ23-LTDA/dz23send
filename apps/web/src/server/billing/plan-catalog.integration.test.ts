import { Plan } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "~/server/db";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
} from "~/test/integration/helpers";
import {
  createCatalogVersion,
  getCatalogEntryForSubscription,
  getCurrentCatalog,
} from "./plan-catalog";

const describeIntegration = integrationEnabled ? describe : describe.skip;

describeIntegration("versioned plan catalog", () => {
  beforeEach(async () => resetDatabase());
  afterAll(async () => closeIntegrationConnections());

  it("keeps the previous catalog active for an existing subscription", async () => {
    const team = await createTeam({ name: "Catalog team", plan: Plan.BASIC });
    const subscription = await db.subscription.create({
      data: {
        id: "sub_catalog_v1",
        teamId: team.id,
        status: "active",
        priceId: "price_v1",
        priceIds: ["price_v1"],
        catalogVersionId: "catalog-v1",
      },
    });
    const next = await createCatalogVersion(
      [
        { plan: Plan.FREE, monthlyPriceCents: 0, includedUnits: 3000, unitPriceCents: 0 },
        { plan: Plan.BASIC, stripePriceId: "price_v2", monthlyPriceCents: 1500, includedUnits: 50000, unitPriceCents: 1 },
      ],
      new Date("2027-01-01T00:00:00.000Z"),
    );

    expect(next.version).toBe(2);
    await expect(getCurrentCatalog(new Date("2026-12-31T23:59:59.000Z"))).resolves.toMatchObject({ version: 1 });
    await expect(getCurrentCatalog(new Date("2027-01-01T00:00:00.000Z"))).resolves.toMatchObject({ version: 2 });
    await expect(getCatalogEntryForSubscription(subscription.id)).resolves.toMatchObject({
      monthlyPriceCents: 1000,
      includedUnits: 25000,
    });
  });

  it("rejects duplicate plans and invalid monetary values before writing", async () => {
    await expect(
      createCatalogVersion(
        [
          { plan: Plan.FREE, monthlyPriceCents: 0, includedUnits: 1, unitPriceCents: 0 },
          { plan: Plan.FREE, monthlyPriceCents: 1, includedUnits: 1, unitPriceCents: 0 },
        ],
        new Date("2027-02-01T00:00:00.000Z"),
      ),
    ).rejects.toThrow("Duplicate plan");
    await expect(
      createCatalogVersion(
        [{ plan: Plan.BASIC, monthlyPriceCents: -1, includedUnits: 1, unitPriceCents: 0 }],
        new Date("2027-02-01T00:00:00.000Z"),
      ),
    ).rejects.toThrow("Invalid catalog value");
    await expect(db.planCatalogVersion.count()).resolves.toBe(1);
  });
});
