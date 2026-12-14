import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { WebhookCallStatus, WebhookStatus } from "@prisma/client";
import { db } from "~/server/db";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
} from "~/test/integration/helpers";
import { findEarlierPendingWebhookCall } from "./webhook-ordering";

const describeIntegration = integrationEnabled ? describe : describe.skip;

describeIntegration("Webhook ordering persistence", () => {
  afterAll(async () => {
    await closeIntegrationConnections();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  it("blocks a later call until the earlier call reaches a terminal state", async () => {
    const team = await createTeam();
    const webhook = await db.webhook.create({
      data: {
        teamId: team.id,
        url: "https://hooks.example.test/events",
        secret: "whsec_integration",
        eventTypes: ["contact.created"],
        status: WebhookStatus.ACTIVE,
      },
    });
    const olderCreatedAt = new Date("2026-12-14T00:00:00.000Z");
    const newerCreatedAt = new Date("2026-12-14T00:00:01.000Z");
    const older = await db.webhookCall.create({
      data: {
        webhookId: webhook.id,
        teamId: team.id,
        eventId: "event-older",
        type: "contact.created",
        payload: JSON.stringify({ id: "contact-older" }),
        status: WebhookCallStatus.PENDING,
        attempt: 0,
        createdAt: olderCreatedAt,
      },
    });
    const newer = await db.webhookCall.create({
      data: {
        webhookId: webhook.id,
        teamId: team.id,
        eventId: "event-newer",
        type: "contact.created",
        payload: JSON.stringify({ id: "contact-newer" }),
        status: WebhookCallStatus.PENDING,
        attempt: 0,
        createdAt: newerCreatedAt,
      },
    });

    await expect(findEarlierPendingWebhookCall(newer)).resolves.toMatchObject({
      id: older.id,
      status: WebhookCallStatus.PENDING,
    });

    await db.webhookCall.update({
      where: { id: older.id },
      data: { status: WebhookCallStatus.DELIVERED },
    });

    await expect(findEarlierPendingWebhookCall(newer)).resolves.toBeNull();
    await expect(
      db.webhookCall.findMany({
        where: { webhookId: webhook.id },
        orderBy: { createdAt: "asc" },
        select: { eventId: true, status: true },
      }),
    ).resolves.toEqual([
      { eventId: "event-older", status: WebhookCallStatus.DELIVERED },
      { eventId: "event-newer", status: WebhookCallStatus.PENDING },
    ]);
  });
});
