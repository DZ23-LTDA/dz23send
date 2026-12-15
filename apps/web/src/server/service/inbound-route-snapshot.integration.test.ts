import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "~/server/db";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
} from "~/test/integration/helpers";
import { readInboundRouteSnapshot } from "./inbound-route-snapshot";

const describeIntegration = integrationEnabled ? describe : describe.skip;

describeIntegration("inbound route snapshot integration", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeIntegrationConnections();
  });

  it("reads active aliases and verified destinations without crossing tenants", async () => {
    const team = await createTeam({ name: "Inbound Snapshot Team" });
    const otherTeam = await createTeam({ name: "Other Snapshot Team" });
    const verified = await db.forwardingDestination.create({
      data: { teamId: team.id, email: "verified@example.test", verifiedAt: new Date() },
    });
    const pending = await db.forwardingDestination.create({
      data: { teamId: team.id, email: "pending@example.test" },
    });
    const otherDestination = await db.forwardingDestination.create({
      data: { teamId: otherTeam.id, email: "other@example.test", verifiedAt: new Date() },
    });

    await db.alias.create({
      data: {
        teamId: team.id,
        address: "Alias@Example.TEST",
        destinations: {
          create: [{ destinationId: verified.id }, { destinationId: pending.id }],
        },
      },
    });
    await db.alias.create({
      data: {
        teamId: team.id,
        address: "disabled@example.test",
        enabled: false,
        destinations: { create: { destinationId: verified.id } },
      },
    });
    await db.alias.create({
      data: {
        teamId: otherTeam.id,
        address: "other@example.test",
        destinations: { create: { destinationId: otherDestination.id } },
      },
    });

    await expect(readInboundRouteSnapshot(team.id)).resolves.toEqual({
      tenants: {
        [team.id]: { aliases: { "alias@example.test": [verified.id] } },
      },
    });
    await expect(readInboundRouteSnapshot()).resolves.toEqual({
      tenants: {
        [team.id]: { aliases: { "alias@example.test": [verified.id] } },
        [otherTeam.id]: { aliases: { "other@example.test": [otherDestination.id] } },
      },
    });
  });

  it("projects a mailbox and alias together for one envelope address", async () => {
    const team = await createTeam({ name: "Dual route team" });
    const destination = await db.forwardingDestination.create({
      data: { teamId: team.id, email: "forward@example.test", verifiedAt: new Date() },
    });
    await db.alias.create({
      data: {
        teamId: team.id,
        address: "dual@example.test",
        destinations: { create: { destinationId: destination.id } },
      },
    });
    const mailbox = await db.mailbox.create({
      data: { teamId: team.id, address: "DUAL@EXAMPLE.TEST" },
    });

    await expect(readInboundRouteSnapshot(team.id)).resolves.toEqual({
      tenants: {
        [team.id]: {
          aliases: { "dual@example.test": [destination.id] },
          mailboxes: { "dual@example.test": [mailbox.id] },
        },
      },
    });
  });

  it("projects runtime SRS configuration with verified forwarding routes", async () => {
    const team = await createTeam({ name: "Runtime SRS snapshot team" });
    const destination = await db.forwardingDestination.create({
      data: { teamId: team.id, email: "forward@example.test", verifiedAt: new Date() },
    });
    await db.alias.create({
      data: {
        teamId: team.id,
        address: "srs@example.test",
        destinations: { create: { destinationId: destination.id } },
      },
    });

    const previous = {
      domain: process.env.DZ23_FORWARDING_DOMAIN,
      id: process.env.DZ23_SRS_SECRET_ID,
      secret: process.env.DZ23_SRS_SECRET,
    };
    process.env.DZ23_FORWARDING_DOMAIN = "forward.runtime.test";
    process.env.DZ23_SRS_SECRET_ID = "runtime-current";
    process.env.DZ23_SRS_SECRET = "runtime-secret-0123456789";
    try {
      await expect(readInboundRouteSnapshot(team.id)).resolves.toEqual({
        tenants: {
          [team.id]: {
            aliases: { "srs@example.test": [destination.id] },
            forwardingDestinations: {
              [destination.id]: {
                forwardingDomain: "forward.runtime.test",
                srsSecrets: [{ id: "runtime-current", value: "runtime-secret-0123456789" }],
              },
            },
          },
        },
      });
    } finally {
      for (const [key, value] of Object.entries({
        DZ23_FORWARDING_DOMAIN: previous.domain,
        DZ23_SRS_SECRET_ID: previous.id,
        DZ23_SRS_SECRET: previous.secret,
      })) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});
