import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "~/server/db";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
} from "~/test/integration/helpers";
import {
  deliverForwardingMessage,
  reconcileForwardingDeliveries,
} from "./forwarding-delivery";

const describeIntegration = integrationEnabled ? describe : describe.skip;

describeIntegration("forwarding delivery persistence", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeIntegrationConnections();
  });

  it("delivers one destination idempotently and keeps tenant isolation", async () => {
    const team = await createTeam({ name: "Forwarding Delivery Team" });
    const otherTeam = await createTeam({ name: "Other Forwarding Team" });
    const destination = await db.forwardingDestination.create({
      data: {
        teamId: team.id,
        email: "verified@example.test",
        verifiedAt: new Date(),
      },
    });
    const sendRaw = vi.fn(async () => "<forward-transport-1>");
    const input = {
      messageId: "inbound-message-1",
      teamId: team.id,
      destinationId: destination.id,
      raw: "Subject: integration\r\n\r\nbody",
      mailFrom: "sender@example.test",
    };

    await expect(
      deliverForwardingMessage(db, input, sendRaw),
    ).resolves.toMatchObject({ status: "DELIVERED" });
    await expect(deliverForwardingMessage(db, input, sendRaw)).resolves.toEqual(
      {
        status: "ALREADY_DELIVERED",
        transportId: "<forward-transport-1>",
      },
    );
    expect(sendRaw).toHaveBeenCalledTimes(1);
    await expect(
      db.forwardingDelivery.findUnique({
        where: {
          messageId_destinationId: {
            messageId: input.messageId,
            destinationId: destination.id,
          },
        },
        select: {
          teamId: true,
          status: true,
          attempts: true,
          transportId: true,
        },
      }),
    ).resolves.toEqual({
      teamId: team.id,
      status: "COMPLETED",
      attempts: 1,
      transportId: "<forward-transport-1>",
    });

    await expect(
      deliverForwardingMessage(db, { ...input, teamId: otherTeam.id }, sendRaw),
    ).rejects.toThrow("FORWARDING_DESTINATION_NOT_VERIFIED");
    await expect(
      db.forwardingDelivery.count({ where: { teamId: otherTeam.id } }),
    ).resolves.toBe(0);
    await db.forwardingDestination.delete({ where: { id: destination.id } });
    await expect(
      db.forwardingDelivery.findFirst({
        where: { messageId: input.messageId, teamId: team.id },
        select: { status: true, destinationId: true },
      }),
    ).resolves.toEqual({ status: "COMPLETED", destinationId: null });
  });

  it("retains a failed row and retries it without creating a second effect", async () => {
    const team = await createTeam({ name: "Forwarding Retry Team" });
    const destination = await db.forwardingDestination.create({
      data: {
        teamId: team.id,
        email: "retry@example.test",
        verifiedAt: new Date(),
      },
    });
    const sendRaw = vi
      .fn()
      .mockRejectedValueOnce(new Error("temporary MTA unavailable"))
      .mockResolvedValueOnce("<retry-transport-1>");
    const input = {
      messageId: "inbound-message-retry",
      teamId: team.id,
      destinationId: destination.id,
      raw: "Subject: retry\r\n\r\nbody",
    };

    const firstNow = new Date("2026-12-13T12:00:00Z");
    await expect(
      deliverForwardingMessage(db, input, sendRaw, firstNow),
    ).rejects.toThrow("temporary MTA unavailable");
    await expect(
      deliverForwardingMessage(
        db,
        input,
        sendRaw,
        new Date(firstNow.getTime() + 5_001),
      ),
    ).resolves.toMatchObject({ status: "DELIVERED" });
    expect(sendRaw).toHaveBeenCalledTimes(2);
    await expect(
      db.forwardingDelivery.findUnique({
        where: {
          messageId_destinationId: {
            messageId: input.messageId,
            destinationId: destination.id,
          },
        },
        select: { status: true, attempts: true, lastError: true },
      }),
    ).resolves.toEqual({ status: "COMPLETED", attempts: 2, lastError: null });
  });

  it("reserves one forwarding unit per destination and enforces the tenant cap", async () => {
    const team = await createTeam({ name: "Forwarding Quota Team" });
    await db.team.update({
      where: { id: team.id },
      data: { plan: "BASIC", isActive: true, dailyEmailLimit: 1 },
    });
    const [firstDestination, secondDestination] = await Promise.all([
      db.forwardingDestination.create({
        data: {
          teamId: team.id,
          email: "first@example.test",
          verifiedAt: new Date(),
        },
      }),
      db.forwardingDestination.create({
        data: {
          teamId: team.id,
          email: "second@example.test",
          verifiedAt: new Date(),
        },
      }),
    ]);
    const sendRaw = vi.fn(async () => "<quota-transport>");

    await expect(
      deliverForwardingMessage(
        db,
        {
          messageId: "quota-message-1",
          teamId: team.id,
          destinationId: firstDestination.id,
          raw: "Subject: first\r\n\r\nbody",
        },
        sendRaw,
      ),
    ).resolves.toMatchObject({ status: "DELIVERED" });
    await expect(
      deliverForwardingMessage(
        db,
        {
          messageId: "quota-message-2",
          teamId: team.id,
          destinationId: secondDestination.id,
          raw: "Subject: second\r\n\r\nbody",
        },
        sendRaw,
      ),
    ).resolves.toEqual({ status: "QUOTA_EXHAUSTED", available: 0 });

    expect(sendRaw).toHaveBeenCalledTimes(1);
    await expect(
      db.forwardingQuotaReservation.count({ where: { teamId: team.id } }),
    ).resolves.toBe(1);
    await expect(
      db.forwardingQuotaReservation.findFirst({
        where: { teamId: team.id },
        select: {
          status: true,
          units: true,
          messageId: true,
          destinationId: true,
        },
      }),
    ).resolves.toMatchObject({
      status: "SETTLED",
      units: 1,
      messageId: "quota-message-1",
      destinationId: firstDestination.id,
    });
  });

  it("releases abandoned leases and marks exhausted effects terminally", async () => {
    const team = await createTeam({ name: "Forwarding Reconciliation Team" });
    const destination = await db.forwardingDestination.create({
      data: {
        teamId: team.id,
        email: "lease@example.test",
        verifiedAt: new Date(),
      },
    });
    const lockedAt = new Date("2026-12-13T11:00:00Z");
    await db.forwardingDelivery.createMany({
      data: [
        {
          messageId: "lease-message",
          teamId: team.id,
          destinationId: destination.id,
          destinationTeamId: team.id,
          status: "PROCESSING",
          attempts: 2,
          availableAt: lockedAt,
          lockedAt,
        },
        {
          messageId: "exhausted-message",
          teamId: team.id,
          destinationId: destination.id,
          destinationTeamId: team.id,
          status: "PROCESSING",
          attempts: 8,
          availableAt: lockedAt,
          lockedAt,
        },
      ],
    });

    await expect(
      reconcileForwardingDeliveries(db, {
        now: new Date("2026-12-13T12:00:00Z"),
        leaseMs: 120_000,
      }),
    ).resolves.toEqual({ released: 1, exhausted: 1 });
    await expect(
      db.forwardingDelivery.findMany({
        where: { teamId: team.id },
        orderBy: { messageId: "asc" },
        select: {
          messageId: true,
          status: true,
          lockedAt: true,
          lastError: true,
        },
      }),
    ).resolves.toEqual([
      {
        messageId: "exhausted-message",
        status: "EXHAUSTED",
        lockedAt: null,
        lastError: "FORWARDING_PROCESSING_LEASE_EXPIRED",
      },
      {
        messageId: "lease-message",
        status: "FAILED",
        lockedAt: null,
        lastError: "FORWARDING_PROCESSING_LEASE_EXPIRED",
      },
    ]);
  });
});
