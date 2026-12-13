import { ProductModule } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "~/server/db";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
} from "~/test/integration/helpers";
import { getModuleEntitlements, hasModuleEntitlement } from "./module-entitlements";

const describeIntegration = integrationEnabled ? describe : describe.skip;

describeIntegration("module entitlements", () => {
  beforeEach(async () => resetDatabase());
  afterAll(async () => closeIntegrationConnections());

  it("keeps Send, Forward and Mailbox independent and fail-closed", async () => {
    const team = await createTeam({ name: "Module Entitlement Team" });
    await db.teamModuleEntitlement.createMany({
      data: [
        { teamId: team.id, module: ProductModule.SEND, enabled: true, stripePriceId: "price_send" },
        { teamId: team.id, module: ProductModule.FORWARD, enabled: false, stripePriceId: "price_forward" },
      ],
    });

    await expect(hasModuleEntitlement(team.id, ProductModule.SEND)).resolves.toBe(true);
    await expect(hasModuleEntitlement(team.id, ProductModule.FORWARD)).resolves.toBe(false);
    await expect(hasModuleEntitlement(team.id, ProductModule.MAILBOX)).resolves.toBe(false);
    await expect(getModuleEntitlements(team.id)).resolves.toMatchObject({
      SEND: { enabled: true, stripePriceId: "price_send" },
      FORWARD: { enabled: false, stripePriceId: "price_forward" },
      MAILBOX: { enabled: false, stripePriceId: null },
    });
  });
});
