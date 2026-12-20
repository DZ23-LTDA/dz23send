import { describe, expect, it } from "vitest";
import {
  MAX_FORWARDING_HOPS,
  createForwardingRouteToken,
  resolveForwardingRecipients,
  verifyForwardingRouteToken,
} from "./forwarding-router";

const secret = "test-forwarding-secret";
const verifiedAt = new Date("2026-12-13T00:00:00.000Z");

function route(
  overrides: Partial<Parameters<typeof resolveForwardingRecipients>[0]> = {},
) {
  return {
    address: "alias@example.test",
    enabled: true,
    destinations: [
      { email: "One@destination.test", verifiedAt },
      { email: "one@destination.test", verifiedAt },
      { email: "unverified@destination.test", verifiedAt: null },
    ],
    ...overrides,
  };
}

describe("forwarding route safety", () => {
  it("deduplicates only verified destinations and binds the token to tenant/message", () => {
    const result = resolveForwardingRecipients(route(), {
      tenantId: 7,
      messageId: "message-1",
      secret,
    });

    expect(result.recipients).toEqual(["one@destination.test"]);
    expect(result.routingHistory).toEqual(["alias@example.test"]);
    expect(verifyForwardingRouteToken(result.routeToken, secret)).toMatchObject(
      {
        tenantId: 7,
        messageId: "message-1",
        hop: 0,
      },
    );
    expect(() =>
      resolveForwardingRecipients(route(), {
        tenantId: 8,
        messageId: "message-1",
        secret,
        routeToken: result.routeToken,
      }),
    ).toThrow("FORWARDING_ROUTE_CONTEXT_MISMATCH");
  });

  it("rejects tampering, repeated aliases, and excessive hops", () => {
    const first = resolveForwardingRecipients(route(), {
      tenantId: 7,
      messageId: "message-1",
      secret,
    });
    const [version, payload, signature] = first.routeToken.split(".");
    expect(() =>
      verifyForwardingRouteToken(`${version}.${payload}x.${signature}`, secret),
    ).toThrow();

    expect(() =>
      resolveForwardingRecipients(route({ address: "next@example.test" }), {
        tenantId: 7,
        messageId: "message-1",
        secret,
        routeToken: first.routeToken,
        routingHistory: ["alias@example.test"],
      }),
    ).not.toThrow();

    const loopToken = createForwardingRouteToken(
      {
        tenantId: 7,
        messageId: "message-1",
        hop: 0,
        history: ["next@example.test"],
      },
      secret,
    );
    expect(() =>
      resolveForwardingRecipients(route({ address: "next@example.test" }), {
        tenantId: 7,
        messageId: "message-1",
        secret,
        routeToken: loopToken,
      }),
    ).toThrow("FORWARDING_LOOP_DETECTED");

    const hopToken = createForwardingRouteToken(
      {
        tenantId: 7,
        messageId: "message-1",
        hop: MAX_FORWARDING_HOPS - 1,
        history: [],
      },
      secret,
    );
    expect(() =>
      resolveForwardingRecipients(route(), {
        tenantId: 7,
        messageId: "message-1",
        secret,
        routeToken: hopToken,
      }),
    ).toThrow("FORWARDING_HOP_LIMIT");
  });

  it("rejects disabled aliases and aliases without verified destinations", () => {
    expect(() =>
      resolveForwardingRecipients(route({ enabled: false }), {
        tenantId: 7,
        messageId: "message-1",
        secret,
      }),
    ).toThrow("FORWARDING_ALIAS_DISABLED");
    expect(() =>
      resolveForwardingRecipients(
        route({
          destinations: [{ email: "x@example.test", verifiedAt: null }],
        }),
        {
          tenantId: 7,
          messageId: "message-1",
          secret,
        },
      ),
    ).toThrow("NO_VERIFIED_FORWARDING_DESTINATIONS");
  });

  it("rejects malformed signed history before it can reach routing", () => {
    expect(() =>
      createForwardingRouteToken(
        {
          tenantId: 7,
          messageId: "message-1",
          hop: 0,
          history: ["Alias@Example.Test", "alias@example.test"],
        },
        secret,
      ),
    ).toThrow("FORWARDING_LOOP_DETECTED");

    expect(() =>
      createForwardingRouteToken(
        {
          tenantId: 7,
          messageId: "m".repeat(129),
          hop: 0,
          history: ["alias@example.test"],
        },
        secret,
      ),
    ).toThrow();
  });
});
