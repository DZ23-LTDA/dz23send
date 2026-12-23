import { describe, expect, it, vi } from "vitest";
import {
  deliverForwardingMessage,
  reconcileForwardingBounce,
  reconcileForwardingDeliveries,
} from "./forwarding-delivery";
import { createForwardingRouteToken } from "./forwarding-router";

function fakeDb() {
  const row = {
    id: "delivery-1",
    status: "PENDING",
    leaseToken: null as string | null,
    transportId: null as string | null,
  };
  const quota = {
    id: null as string | null,
    deliveryId: null as string | null,
    status: "RESERVED",
    units: 1,
  };
  const forwardingQuotaReservation = {
    findUnique: vi.fn(async () => (quota.id ? quota : null)),
    aggregate: vi.fn(async () => ({ _sum: { units: 0 } })),
    create: vi.fn(async ({ data }: { data: typeof quota }) => {
      Object.assign(quota, data);
      quota.id = "quota-1";
      return quota;
    }),
    update: vi.fn(async ({ data }: { data: Partial<typeof quota> }) => {
      Object.assign(quota, data);
      return quota;
    }),
    updateMany: vi.fn(async ({ data }: { data: Partial<typeof quota> }) => {
      Object.assign(quota, data);
      return { count: quota.id ? 1 : 0 };
    }),
  };
  const fake = {
    row,
    team: {
      findUnique: vi.fn(async () => ({
        plan: "FREE",
        isActive: true,
        dailyEmailLimit: 100,
      })),
    },
    $executeRaw: vi.fn(async () => 1),
    $transaction: vi.fn(async (callback: (tx: unknown) => unknown) =>
      callback(fake),
    ),
    forwardingQuotaReservation,
    forwardingDestination: {
      findFirst: vi.fn(async () => ({
        id: "destination-1",
        email: "dest@example.test",
      })),
    },
    forwardingDelivery: {
      upsert: vi.fn(async () => row),
      updateMany: vi.fn(
        async ({
          data,
        }: {
          data: Record<string, unknown>;
          where?: Record<string, unknown>;
        }) => {
          Object.assign(row, data);
          return { count: 1 };
        },
      ),
      findMany: vi.fn(async () => []),
      findFirst: vi.fn(async () => ({ id: "delivery-1", status: "COMPLETED" })),
    },
  };
  return fake;
}

describe("forwarding delivery effect", () => {
  it("keeps the signed route identity stable across a new local SMTP message id", async () => {
    const fake = fakeDb();
    const db = fake as unknown as Parameters<
      typeof deliverForwardingMessage
    >[0];
    const routeSecret = "route-secret-for-cross-hop-test-32-bytes";
    const routeToken = createForwardingRouteToken(
      {
        tenantId: 7,
        messageId: "stable-route-message",
        hop: 0,
        history: ["alias@example.test"],
        audience: ["next@example.test"],
        issuedAt: Math.floor(Date.now() / 1000),
        expiresAt: Math.floor(Date.now() / 1000) + 900,
      },
      routeSecret,
    );

    await expect(
      deliverForwardingMessage(
        db,
        {
          messageId: "new-local-smtp-message",
          teamId: 7,
          destinationId: "destination-1",
          raw: "Subject: test\r\n\r\nbody",
          routeToken,
          routeContextMessageId: "stable-route-message",
          routeSecret,
        },
        vi.fn(async () => "<transport-cross-hop>"),
      ),
    ).resolves.toMatchObject({ status: "DELIVERED" });
  });

  it("delivers once and returns the durable result on replay", async () => {
    const fake = fakeDb();
    const db = fake as unknown as Parameters<
      typeof deliverForwardingMessage
    >[0];
    const sendRaw = vi.fn(async () => "<transport-1>");
    const input = {
      messageId: "message-1",
      teamId: 7,
      destinationId: "destination-1",
      raw: "Subject: test\r\n\r\nbody",
      mailFrom: "sender@example.test",
    };

    await expect(
      deliverForwardingMessage(
        db,
        input,
        sendRaw,
        new Date("2026-12-13T12:00:00Z"),
      ),
    ).resolves.toEqual({ status: "DELIVERED", transportId: "<transport-1>" });
    fake.row.status = "COMPLETED";
    fake.row.transportId = "<transport-1>";
    await expect(deliverForwardingMessage(db, input, sendRaw)).resolves.toEqual(
      {
        status: "ALREADY_DELIVERED",
        transportId: "<transport-1>",
      },
    );
    expect(sendRaw).toHaveBeenCalledTimes(1);
  });

  it("records a failed attempt and allows a later claim", async () => {
    const fake = fakeDb();
    const db = fake as unknown as Parameters<
      typeof deliverForwardingMessage
    >[0];
    const sendRaw = vi
      .fn()
      .mockRejectedValueOnce(new Error("temporary smtp failure"))
      .mockResolvedValueOnce("<transport-2>");
    const input = {
      messageId: "message-2",
      teamId: 7,
      destinationId: "destination-1",
      raw: "Subject: test\r\n\r\nbody",
    };

    const firstNow = new Date("2026-12-13T12:00:00Z");
    await expect(
      deliverForwardingMessage(db, input, sendRaw, firstNow),
    ).rejects.toThrow("temporary smtp failure");
    expect(fake.row.status).toBe("FAILED");
    await expect(
      deliverForwardingMessage(
        db,
        input,
        sendRaw,
        new Date(firstNow.getTime() + 5_001),
      ),
    ).resolves.toMatchObject({ status: "DELIVERED" });
  });

  it("validates a route proof before claiming the durable delivery", async () => {
    const fake = fakeDb();
    const routeSecret = "route-secret-for-unit-test-32-bytes";
    const messageId = "message-route-proof";
    const routingHistory = ["alias@example.test"];
    const routeToken = createForwardingRouteToken(
      {
        tenantId: 7,
        messageId,
        hop: 0,
        history: routingHistory,
        audience: ["next@example.test"],
        issuedAt: Math.floor(Date.now() / 1000),
        expiresAt: Math.floor(Date.now() / 1000) + 900,
      },
      routeSecret,
    );
    const sendRaw = vi.fn(async () => "<transport-proof>");

    await expect(
      deliverForwardingMessage(
        fake as unknown as Parameters<typeof deliverForwardingMessage>[0],
        {
          messageId,
          teamId: 7,
          destinationId: "destination-1",
          raw: "Subject: proof\r\n\r\nbody",
          routeToken,
          routingHistory,
          routeSecret,
        },
        sendRaw,
      ),
    ).resolves.toEqual({
      status: "DELIVERED",
      transportId: "<transport-proof>",
    });
    expect(sendRaw).toHaveBeenCalledTimes(1);

    await expect(
      deliverForwardingMessage(
        fake as unknown as Parameters<typeof deliverForwardingMessage>[0],
        {
          messageId: "message-route-proof-other",
          teamId: 7,
          destinationId: "destination-1",
          raw: "message",
          routeToken,
          routingHistory,
          routeSecret,
        },
        sendRaw,
      ),
    ).rejects.toThrow("FORWARDING_ROUTE_CONTEXT_MISMATCH");
  });

  it("does not let a stale worker complete a lease claimed by a newer worker", async () => {
    const fake = fakeDb();
    const db = fake as unknown as Parameters<
      typeof deliverForwardingMessage
    >[0];
    fake.forwardingDelivery.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });

    await expect(
      deliverForwardingMessage(
        db,
        {
          messageId: "message-stale",
          teamId: 7,
          destinationId: "destination-1",
          raw: "Subject: test\r\n\r\nbody",
        },
        vi.fn(async () => "<transport-stale>"),
      ),
    ).rejects.toThrow("FORWARDING_LEASE_LOST");

    const completionWhere = fake.forwardingDelivery.updateMany.mock
      .calls[1]?.[0]?.where as Record<string, unknown>;
    expect(completionWhere).toMatchObject({
      id: "delivery-1",
      status: "PROCESSING",
    });
    expect(completionWhere.leaseToken).toEqual(expect.any(String));
  });

  it("rejects an unverified or cross-tenant destination before claiming", async () => {
    const fake = fakeDb();
    const db = fake as unknown as Parameters<
      typeof deliverForwardingMessage
    >[0];
    fake.forwardingDestination.findFirst.mockImplementationOnce(
      async () => null as never,
    );
    await expect(
      deliverForwardingMessage(
        db,
        {
          messageId: "message-3",
          teamId: 8,
          destinationId: "destination-1",
          raw: "message",
        },
        vi.fn(),
      ),
    ).rejects.toThrow("FORWARDING_DESTINATION_NOT_VERIFIED");
    expect(fake.forwardingDelivery.upsert).not.toHaveBeenCalled();
  });

  it("releases an expired lease and exhausts a row at the attempt limit", async () => {
    const db = fakeDb();
    const rows = [
      {
        id: "release",
        attempts: 2,
        lockedAt: new Date("2026-12-13T11:00:00Z"),
      },
      {
        id: "exhaust",
        attempts: 8,
        lockedAt: new Date("2026-12-13T11:00:00Z"),
      },
    ];
    db.forwardingDelivery.findMany.mockResolvedValueOnce(rows as never);
    const result = await reconcileForwardingDeliveries(
      db as unknown as Parameters<typeof deliverForwardingMessage>[0],
      { now: new Date("2026-12-13T12:00:00Z"), leaseMs: 120_000 },
    );
    expect(result).toEqual({ released: 1, exhausted: 1 });
  });

  it("correlates a bounce once and makes replay idempotent", async () => {
    const db = fakeDb();
    const bounceDb = db as unknown as Parameters<
      typeof reconcileForwardingBounce
    >[0];
    db.forwardingDelivery.findFirst.mockResolvedValue({
      id: "delivery-1",
      status: "COMPLETED",
    } as never);
    await expect(
      reconcileForwardingBounce(bounceDb, {
        messageId: "message-1",
        teamId: 7,
        destinationId: "destination-1",
        correlationId: "message-1:destination-1",
        finalRecipient: "sender@example.test",
      }),
    ).resolves.toEqual({ status: "CORRELATED" });
    expect(db.forwardingDelivery.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          teamId: 7,
          status: { not: "BOUNCED" },
        }),
        data: expect.objectContaining({ status: "BOUNCED" }),
      }),
    );

    db.forwardingDelivery.findFirst.mockResolvedValue({
      id: "delivery-1",
      status: "BOUNCED",
    } as never);
    await expect(
      reconcileForwardingBounce(bounceDb, {
        messageId: "message-1",
        teamId: 7,
        destinationId: "destination-1",
        correlationId: "message-1:destination-1",
        finalRecipient: "sender@example.test",
      }),
    ).resolves.toEqual({ status: "ALREADY_BOUNCED" });
  });

  it("rejects a correlation token that does not match the durable key", async () => {
    const db = fakeDb();
    await expect(
      reconcileForwardingBounce(
        db as unknown as Parameters<typeof reconcileForwardingBounce>[0],
        {
          messageId: "message-1",
          teamId: 7,
          destinationId: "destination-1",
          correlationId: "other-message:destination-1",
          finalRecipient: "sender@example.test",
        },
      ),
    ).rejects.toThrow("INVALID_FORWARDING_BOUNCE");
    expect(db.forwardingDelivery.findFirst).not.toHaveBeenCalled();
  });
});
