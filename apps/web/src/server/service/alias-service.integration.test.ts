import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "~/server/db";
import { importAliasesFromCsv } from "~/server/service/alias-service";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
  resetRedis,
} from "~/test/integration/helpers";

const describeIntegration = integrationEnabled ? describe : describe.skip;

describeIntegration("alias CSV import integration", () => {
  beforeEach(async () => {
    await resetDatabase();
    await resetRedis();
  });

  afterAll(async () => {
    await closeIntegrationConnections();
  });

  it("imports only verified destinations and is additive/idempotent", async () => {
    const team = await createTeam({ name: "Alias Import Team" });
    const otherTeam = await createTeam({ name: "Other Tenant" });
    const destination = await db.forwardingDestination.create({
      data: { teamId: team.id, email: "verified@example.test", verifiedAt: new Date() },
    });
    await db.forwardingDestination.create({
      data: { teamId: otherTeam.id, email: "verified@example.test", verifiedAt: new Date() },
    });

    await expect(importAliasesFromCsv(team.id, "alias, destination\nalias@example.test,verified@example.test\n"))
      .resolves.toMatchObject({ aliases: 1, createdAliases: 1, linkedDestinations: 1, rows: 1 });
    await expect(importAliasesFromCsv(team.id, "alias,destination\nalias@example.test,verified@example.test\n"))
      .resolves.toMatchObject({ aliases: 1, createdAliases: 0, linkedDestinations: 0, rows: 1 });

    const alias = await db.alias.findUnique({
      where: { teamId_address: { teamId: team.id, address: "alias@example.test" } },
      include: { destinations: true },
    });
    expect(alias?.destinations).toHaveLength(1);
    expect(alias?.destinations[0]?.destinationId).toBe(destination.id);
  });

  it("rolls back when any imported destination is not verified", async () => {
    const team = await createTeam({ name: "Alias Import Rollback Team" });
    await db.forwardingDestination.create({
      data: { teamId: team.id, email: "pending@example.test" },
    });

    await expect(importAliasesFromCsv(team.id, "alias,destination\nnew@example.test,pending@example.test\n"))
      .rejects.toThrow("DESTINATIONS_NOT_VERIFIED");
    await expect(db.alias.findUnique({ where: { teamId_address: { teamId: team.id, address: "new@example.test" } } }))
      .resolves.toBeNull();
  });
});
