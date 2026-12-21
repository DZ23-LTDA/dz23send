import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  DZ23_INBOUND_SYNC_TOKEN: "x".repeat(32),
  DZ23_FORWARDING_ROUTE_SECRET: "r".repeat(32),
  result: { status: "DELIVERED", transportId: "<transport-1>" },
}));

vi.mock("~/env", () => ({ env: state }));
vi.mock("~/server/db", () => ({ db: {} }));
vi.mock("~/server/mail/owned-smtp", () => ({ sendOwnedSmtpRawEmail: vi.fn() }));
vi.mock("~/server/service/forwarding-delivery", () => ({
  deliverForwardingMessage: vi.fn(async () => state.result),
}));

import { POST } from "./route";

describe("private inbound delivery endpoint", () => {
  it("does not disclose delivery configuration and rejects bad tokens", async () => {
    state.DZ23_INBOUND_SYNC_TOKEN = undefined as unknown as string;
    await expect(
      POST(new Request("http://localhost/internal", { method: "POST" })),
    ).resolves.toMatchObject({ status: 404 });
    state.DZ23_INBOUND_SYNC_TOKEN = "x".repeat(32);
    await expect(
      POST(
        new Request("http://localhost/internal", {
          method: "POST",
          headers: { Authorization: "Bearer wrong" },
        }),
      ),
    ).resolves.toMatchObject({ status: 401 });
  });

  it("accepts a valid authenticated forwarding effect", async () => {
    const response = await POST(
      new Request("http://localhost/internal", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${state.DZ23_INBOUND_SYNC_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messageId: "message-1",
          teamId: 7,
          destinationId: "destination-1",
          raw: "Subject: test\r\n\r\nbody",
          routeToken: "v1.proof.signature",
          routingHistory: ["alias@example.test"],
        }),
      }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      status: "DELIVERED",
    });
    const { deliverForwardingMessage } =
      await import("~/server/service/forwarding-delivery");
    expect(deliverForwardingMessage).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        routeToken: "v1.proof.signature",
        routingHistory: ["alias@example.test"],
        routeSecret: state.DZ23_FORWARDING_ROUTE_SECRET,
      }),
      expect.anything(),
    );
  });

  it("reports an active delivery lease as retryable BUSY", async () => {
    state.result = { status: "BUSY", transportId: "" };
    const response = await POST(
      new Request("http://localhost/internal", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${state.DZ23_INBOUND_SYNC_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messageId: "message-busy",
          teamId: 7,
          destinationId: "destination-1",
          raw: "Subject: test\r\n\r\nbody",
        }),
      }),
    );
    expect(response.status).toBe(202);
    await expect(response.json()).resolves.toMatchObject({ status: "BUSY" });
    state.result = { status: "DELIVERED", transportId: "<transport-1>" };
  });
});
