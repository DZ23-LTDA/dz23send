import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "~/server/db";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
} from "~/test/integration/helpers";
import { deliverForwardingMessage } from "./forwarding-delivery";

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
      data: { teamId: team.id, email: "verified@example.test", verifiedAt: new Date() },
    });
    const sendRaw = vi.fn(async () => "<forward-transport-1>");
    const input = {
      messageId: "inbound-message-1",
      teamId: team.id,
      destinationId: destination.id,
      raw: "Subject: integration\r\n\r\nbody",
      mailFrom: "sender@example.test",
    };

    await expect(deliverForwardingMessage(db, input, sendRaw)).resolves.toMatchObject({ status: "DELIVERED" });
    await expect(deliverForwardingMessage(db, input, sendRaw)).resolves.toEqual({
      status: "ALREADY_DELIVERED",
      transportId: "<forward-transport-1>",
    });
    expect(sendRaw).toHaveBeenCalledTimes(1);
    await expect(db.forwardingDelivery.findUnique({
      where: { messageId_destinationId: { messageId: input.messageId, destinationId: destination.id } },
      select: { teamId: true, status: true, attempts: true, transportId: true },
    })).resolves.toEqual({
      teamId: team.id,
      status: "COMPLETED",
      attempts: 1,
      transportId: "<forward-transport-1>",
    });

    await expect(deliverForwardingMessage(db, { ...input, teamId: otherTeam.id }, sendRaw))
      .rejects.toThrow("FORWARDING_DESTINATION_NOT_VERIFIED");
    await expect(db.forwardingDelivery.count({ where: { teamId: otherTeam.id } })).resolves.toBe(0);
    await db.forwardingDestination.delete({ where: { id: destination.id } });
    await expect(db.forwardingDelivery.findFirst({
      where: { messageId: input.messageId, teamId: team.id },
      select: { status: true, destinationId: true },
    })).resolves.toEqual({ status: "COMPLETED", destinationId: null });
  });

  it("retains a failed row and retries it without creating a second effect", async () => {
    const team = await createTeam({ name: "Forwarding Retry Team" });
    const destination = await db.forwardingDestination.create({
      data: { teamId: team.id, email: "retry@example.test", verifiedAt: new Date() },
    });
    const sendRaw = vi.fn()
      .mockRejectedValueOnce(new Error("temporary MTA unavailable"))
      .mockResolvedValueOnce("<retry-transport-1>");
    const input = {
      messageId: "inbound-message-retry",
      teamId: team.id,
      destinationId: destination.id,
      raw: "Subject: retry\r\n\r\nbody",
    };

    await expect(deliverForwardingMessage(db, input, sendRaw)).rejects.toThrow("temporary MTA unavailable");
    await expect(deliverForwardingMessage(db, input, sendRaw)).resolves.toMatchObject({ status: "DELIVERED" });
    expect(sendRaw).toHaveBeenCalledTimes(2);
    await expect(db.forwardingDelivery.findUnique({
      where: { messageId_destinationId: { messageId: input.messageId, destinationId: destination.id } },
      select: { status: true, attempts: true, lastError: true },
    })).resolves.toEqual({ status: "COMPLETED", attempts: 2, lastError: null });
  });
});
