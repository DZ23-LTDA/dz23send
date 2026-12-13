import { describe, expect, it, vi } from "vitest";
import { deliverForwardingMessage } from "./forwarding-delivery";

function fakeDb() {
  const row = {
    id: "delivery-1",
    status: "PENDING",
    transportId: null as string | null,
  };
  return {
    row,
    forwardingDestination: {
      findFirst: vi.fn(async () => ({ id: "destination-1", email: "dest@example.test" })),
    },
    forwardingDelivery: {
      upsert: vi.fn(async () => row),
      updateMany: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(row, data);
        return { count: 1 };
      }),
    },
  };
}

describe("forwarding delivery effect", () => {
  it("delivers once and returns the durable result on replay", async () => {
    const fake = fakeDb();
    const db = fake as unknown as Parameters<typeof deliverForwardingMessage>[0];
    const sendRaw = vi.fn(async () => "<transport-1>");
    const input = {
      messageId: "message-1",
      teamId: 7,
      destinationId: "destination-1",
      raw: "Subject: test\r\n\r\nbody",
      mailFrom: "sender@example.test",
    };

    await expect(deliverForwardingMessage(db, input, sendRaw, new Date("2026-12-13T12:00:00Z")))
      .resolves.toEqual({ status: "DELIVERED", transportId: "<transport-1>" });
    fake.row.status = "COMPLETED";
    fake.row.transportId = "<transport-1>";
    await expect(deliverForwardingMessage(db, input, sendRaw)).resolves.toEqual({
      status: "ALREADY_DELIVERED",
      transportId: "<transport-1>",
    });
    expect(sendRaw).toHaveBeenCalledTimes(1);
  });

  it("records a failed attempt and allows a later claim", async () => {
    const fake = fakeDb();
    const db = fake as unknown as Parameters<typeof deliverForwardingMessage>[0];
    const sendRaw = vi.fn()
      .mockRejectedValueOnce(new Error("temporary smtp failure"))
      .mockResolvedValueOnce("<transport-2>");
    const input = {
      messageId: "message-2",
      teamId: 7,
      destinationId: "destination-1",
      raw: "Subject: test\r\n\r\nbody",
    };

    await expect(deliverForwardingMessage(db, input, sendRaw)).rejects.toThrow("temporary smtp failure");
    expect(fake.row.status).toBe("FAILED");
    await expect(deliverForwardingMessage(db, input, sendRaw)).resolves.toMatchObject({ status: "DELIVERED" });
  });

  it("rejects an unverified or cross-tenant destination before claiming", async () => {
    const fake = fakeDb();
    const db = fake as unknown as Parameters<typeof deliverForwardingMessage>[0];
    fake.forwardingDestination.findFirst.mockImplementationOnce(async () => null as never);
    await expect(deliverForwardingMessage(db, {
      messageId: "message-3",
      teamId: 8,
      destinationId: "destination-1",
      raw: "message",
    }, vi.fn())).rejects.toThrow("FORWARDING_DESTINATION_NOT_VERIFIED");
    expect(fake.forwardingDelivery.upsert).not.toHaveBeenCalled();
  });
});
