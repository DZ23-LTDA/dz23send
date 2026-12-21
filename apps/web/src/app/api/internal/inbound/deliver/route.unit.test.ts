import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  DZ23_INBOUND_SYNC_TOKEN: "x".repeat(32),
  DZ23_FORWARDING_ROUTE_SECRET: "r".repeat(32),
  DZ23_FORWARDING_DOMAIN: "forward.example.test",
  result: { status: "DELIVERED", transportId: "<transport-1>" },
  resolveError: undefined as string | undefined,
}));

vi.mock("~/env", () => ({ env: state }));
vi.mock("~/server/db", () => ({
  db: {
    forwardingDestination: {
      findFirst: vi.fn(async () => ({ email: "next@forward.example.test" })),
    },
  },
}));
vi.mock("~/server/mail/owned-smtp", () => ({ sendOwnedSmtpRawEmail: vi.fn() }));
vi.mock("~/server/service/alias-service", () => ({
  resolveAliasForwarding: vi.fn(async () => {
    if (state.resolveError) throw new Error(state.resolveError);
    return {
      recipients: ["next@forward.example.test"],
      hop: 1,
      routeToken: "v1.next.signed",
      routingHistory: ["alias@example.test", "next@example.test"],
    };
  }),
}));
vi.mock("~/server/service/forwarding-delivery", () => ({
  deliverForwardingMessage: vi.fn(async () => state.result),
}));

import { POST } from "./route";
import { createForwardingRouteToken } from "~/server/service/forwarding-router";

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
    const incomingRouteToken = createForwardingRouteToken(
      {
        tenantId: 7,
        messageId: "route-message-1",
        hop: 0,
        history: ["alias@example.test"],
        audience: ["alias@example.test"],
        issuedAt: Math.floor(Date.now() / 1000),
        expiresAt: Math.floor(Date.now() / 1000) + 900,
      },
      state.DZ23_FORWARDING_ROUTE_SECRET,
    );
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
          recipient: "next@example.test",
          raw: "Subject: test\r\n\r\nbody",
          routeToken: incomingRouteToken,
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
        routeToken: "v1.next.signed",
        routingHistory: ["alias@example.test", "next@example.test"],
        routeContextMessageId: "route-message-1",
        routeSecret: state.DZ23_FORWARDING_ROUTE_SECRET,
        raw: expect.stringContaining("X-DZ23-Forwarding-Route: v1.next.signed"),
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
          recipient: "next@example.test",
          raw: "Subject: test\r\n\r\nbody",
        }),
      }),
    );
    expect(response.status).toBe(202);
    await expect(response.json()).resolves.toMatchObject({ status: "BUSY" });
    state.result = { status: "DELIVERED", transportId: "<transport-1>" };
  });

  it("returns loop rejection as a terminal 409 for the inbound worker", async () => {
    state.resolveError = "FORWARDING_LOOP_DETECTED";
    const response = await POST(
      new Request("http://localhost/internal", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${state.DZ23_INBOUND_SYNC_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messageId: "message-loop",
          teamId: 7,
          destinationId: "destination-1",
          recipient: "next@example.test",
          raw: "Subject: loop\r\n\r\nbody",
        }),
      }),
    );
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: "FORWARDING_LOOP_DETECTED",
    });
    state.resolveError = undefined;
  });
});
