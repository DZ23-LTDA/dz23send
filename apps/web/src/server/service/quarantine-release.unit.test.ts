import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  DZ23_FORWARDING_ROUTE_SECRET: "r".repeat(32),
  DZ23_FORWARDING_DOMAIN: "forward.example.test",
  item: {
    id: "q-1",
    teamId: 7,
    messageId: "message-1",
    recipient: "Inbox@Example.test",
    remoteAddress: "192.0.2.10",
    mailFrom: "sender@example.test",
    raw: "Subject: held\r\n\r\nbody",
    reason: "policy",
    status: "QUARANTINED",
  },
}));

vi.mock("~/env", () => ({ env: state }));
vi.mock("~/server/mail/owned-smtp", () => ({
  sendOwnedSmtpRawEmail: vi.fn(),
}));
vi.mock("~/server/mail/stalwart-inbound-delivery", () => ({
  deliverInboundMailbox: vi.fn(async () => ({
    status: "DELIVERED",
    storeEmailId: "store-1",
  })),
}));
vi.mock("~/server/service/forwarding-delivery", () => ({
  deliverForwardingMessage: vi.fn(async () => ({
    status: "DELIVERED",
    transportId: "transport-1",
  })),
}));
vi.mock("~/server/service/alias-service", () => ({
  resolveAliasForwarding: vi.fn(async () => ({
    recipients: ["next@forward.example.test"],
    hop: 0,
    routeToken: "v1.route.signed",
    routingHistory: ["inbox@example.test"],
  })),
}));

import { deliverInboundMailbox } from "~/server/mail/stalwart-inbound-delivery";
import { deliverForwardingMessage } from "~/server/service/forwarding-delivery";
import { releaseQuarantineItem } from "./quarantine-release";

function fakeDb(overrides: Record<string, unknown> = {}) {
  let item = { ...state.item };
  const quarantineItem = {
    findFirst: vi.fn(async () => item),
    updateMany: vi.fn(
      async ({
        where,
        data,
      }: {
        where: { status?: string };
        data: Record<string, unknown>;
      }) => {
        if (where.status && item.status !== where.status) return { count: 0 };
        item = { ...item, ...data };
        return { count: 1 };
      },
    ),
    update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
      item = { ...item, ...data };
      return item;
    }),
  };
  return {
    quarantineItem: {
      ...quarantineItem,
    },
    mailbox: { findFirst: vi.fn(async () => null) },
    forwardingDestination: {
      findMany: vi.fn(async () => [
        { id: "destination-1", email: "next@forward.example.test" },
      ]),
    },
    ...overrides,
  } as never;
}

describe("quarantine release", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("delivers to a tenant mailbox before marking the item released", async () => {
    const mailboxFind = vi.fn(async () => ({ id: "mailbox-1" }));
    const db = fakeDb({ mailbox: { findFirst: mailboxFind } });

    const result = await releaseQuarantineItem(db, 7, "q-1");

    expect(result.delivery).toBe("MAILBOX");
    expect(result.item.status).toBe("RELEASED");
    expect(mailboxFind).toHaveBeenCalledWith({
      where: { teamId: 7, address: "inbox@example.test", enabled: true },
      select: { id: true },
    });
    expect(deliverInboundMailbox).toHaveBeenCalledWith(db, {
      teamId: 7,
      mailboxId: "mailbox-1",
      messageId: "message-1",
      raw: state.item.raw,
    });
  });

  it("forwards through verified tenant destinations and preserves the route proof", async () => {
    const db = fakeDb();

    const result = await releaseQuarantineItem(db, 7, "q-1");

    expect(result.delivery).toBe("FORWARDING");
    expect(result.item.status).toBe("RELEASED");
    expect(deliverForwardingMessage).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        teamId: 7,
        destinationId: "destination-1",
        routeToken: "v1.route.signed",
        routeContextMessageId: "message-1",
        routeSecret: state.DZ23_FORWARDING_ROUTE_SECRET,
        raw: expect.stringContaining(
          "X-DZ23-Forwarding-Route: v1.route.signed",
        ),
      }),
      expect.anything(),
    );
  });

  it("does not access another tenant's quarantine item", async () => {
    const findFirst = vi.fn(async () => null);
    const db = fakeDb({ quarantineItem: { findFirst } });

    await expect(releaseQuarantineItem(db, 8, "q-1")).rejects.toThrow(
      "QUARANTINE_ITEM_NOT_FOUND",
    );
    expect(findFirst).toHaveBeenCalledWith({ where: { id: "q-1", teamId: 8 } });
  });

  it("is idempotent for an already released item", async () => {
    const db = fakeDb({
      quarantineItem: {
        findFirst: vi.fn(async () => ({ ...state.item, status: "RELEASED" })),
        update: vi.fn(),
      },
    });

    await expect(releaseQuarantineItem(db, 7, "q-1")).resolves.toMatchObject({
      delivery: "ALREADY_RELEASED",
      effects: [],
      item: { status: "RELEASED" },
    });
    expect(deliverInboundMailbox).not.toHaveBeenCalled();
  });
});
