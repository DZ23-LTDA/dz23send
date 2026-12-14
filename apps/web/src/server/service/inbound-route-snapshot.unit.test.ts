import { describe, expect, it } from "vitest";
import {
  buildInboundRouteSnapshot,
  MAX_INBOUND_ROUTE_DESTINATIONS,
} from "./inbound-route-snapshot";

const destination = (id: string, verifiedAt: Date | null = new Date()) => ({
  destination: { id, verifiedAt },
});

describe("inbound route snapshot", () => {
  it("projects only enabled aliases and verified destinations per tenant", () => {
    expect(
      buildInboundRouteSnapshot([
        {
          teamId: 7,
          address: " Alias@Example.TEST ",
          enabled: true,
          destinations: [destination("verified"), destination("pending", null)],
        },
        {
          teamId: 7,
          address: "disabled@example.test",
          enabled: false,
          destinations: [destination("ignored")],
        },
        {
          teamId: 8,
          address: "other@example.test",
          enabled: true,
          destinations: [destination("other")],
        },
      ]),
    ).toEqual({
      tenants: {
        "7": { aliases: { "alias@example.test": ["verified"] } },
        "8": { aliases: { "other@example.test": ["other"] } },
      },
    });
  });

  it("omits aliases that have no verified destination", () => {
    expect(
      buildInboundRouteSnapshot([
        {
          teamId: 7,
          address: "pending@example.test",
          enabled: true,
          destinations: [destination("pending", null)],
        },
      ]),
    ).toEqual({ tenants: {} });
  });

  it("projects an active mailbox alongside an alias on the same address", () => {
    expect(
      buildInboundRouteSnapshot(
        [{
          teamId: 7,
          address: "dual@example.test",
          enabled: true,
          destinations: [destination("forward-1")],
        }],
        [{ teamId: 7, address: "DUAL@EXAMPLE.TEST", enabled: true, id: "mailbox-7" }],
      ),
    ).toEqual({
      tenants: {
        "7": {
          aliases: { "dual@example.test": ["forward-1"] },
          mailboxes: { "dual@example.test": ["mailbox-7"] },
        },
      },
    });
  });

  it("projects private SRS configuration only for verified forwarding destinations", () => {
    expect(
      buildInboundRouteSnapshot(
        [{
          teamId: 7,
          address: "alias@example.test",
          enabled: true,
          destinations: [destination("forward-1"), destination("pending", null)],
        }],
        [],
        {
          forwardingDomain: "forward.example.test",
          secret: { id: "current", value: "local-test-secret-0123456789" },
        },
      ),
    ).toEqual({
      tenants: {
        "7": {
          aliases: { "alias@example.test": ["forward-1"] },
          forwardingDestinations: {
            "forward-1": {
              forwardingDomain: "forward.example.test",
              srsSecrets: [{ id: "current", value: "local-test-secret-0123456789" }],
            },
          },
        },
      },
    });
  });

  it("fails closed when the route exceeds the inbound fan-out limit", () => {
    expect(() =>
      buildInboundRouteSnapshot([
        {
          teamId: 7,
          address: "fanout@example.test",
          enabled: true,
          destinations: Array.from({ length: MAX_INBOUND_ROUTE_DESTINATIONS + 1 }, (_, index) =>
            destination(`destination-${index}`),
          ),
        },
      ]),
    ).toThrow("INBOUND_ROUTE_DESTINATION_LIMIT");
  });
});
