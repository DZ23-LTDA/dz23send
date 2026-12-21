import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DurableSpool,
  InboundWorker,
  type AliasTable,
  type InboundMessage,
} from "../../../../inbound/src/index.js";
import {
  MAX_FORWARDING_HOPS,
  createForwardingRouteToken,
  resolveForwardingRecipients,
  verifyForwardingRouteToken,
} from "./forwarding-router";

const secret = "test-forwarding-secret";
const verifiedAt = new Date("2026-12-13T00:00:00.000Z");
const issuedAt = Math.floor(Date.now() / 1000);
const expiresAt = issuedAt + 900;

async function withLocalSpool<T>(
  run: (spool: DurableSpool, spoolPath: string) => Promise<T>,
) {
  const root = await mkdtemp(join(tmpdir(), "dz23-fwd004-"));
  const spoolPath = join(root, "inbound-spool.json");
  try {
    return await run(new DurableSpool(spoolPath), spoolPath);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

function forwardingRoute(address: string, destination: string) {
  return {
    address,
    enabled: true,
    destinations: [{ email: destination, verifiedAt }],
  };
}

function forwardingTable(aliases: string[]): AliasTable {
  return {
    tenants: {
      "7": {
        aliases: Object.fromEntries(
          aliases.map((alias) => [alias, [`destination:${alias}`]]),
        ),
      },
    },
  };
}

async function runLocalForwardingHop(
  spool: DurableSpool,
  table: AliasTable,
  nextByAlias: Map<string, string>,
  delivered: string[],
  mutateForwardedMessage?: (message: InboundMessage) => InboundMessage,
) {
  const pending: InboundMessage[] = [];
  const aliasByDestination = new Map<string, string>();
  for (const tenant of Object.values(table.tenants)) {
    for (const [alias, ids] of Object.entries(tenant.aliases)) {
      for (const id of ids) aliasByDestination.set(id, alias);
    }
  }
  const worker = new InboundWorker(spool, table, new Map(), {
    deliverDestination: async (destinationId, message) => {
      const alias = aliasByDestination.get(destinationId);
      if (!alias) throw new Error(`UNKNOWN_TEST_DESTINATION:${destinationId}`);
      const next = nextByAlias.get(alias);
      if (!next) throw new Error(`UNKNOWN_TEST_ALIAS:${alias}`);
      const result = resolveForwardingRecipients(forwardingRoute(alias, next), {
        tenantId: message.tenantId,
        messageId: message.id,
        secret,
        routeToken: message.routeToken,
        routingHistory: message.routingHistory,
      });
      const forwarded: InboundMessage = {
        ...message,
        recipient: result.recipients[0]!,
        routeToken: result.routeToken,
        routingHistory: result.routingHistory,
      };
      pending.push(mutateForwardedMessage?.(forwarded) ?? forwarded);
      delivered.push(alias);
    },
  });

  const result = await worker.runOnce();
  for (const message of pending) await spool.enqueue(message);
  return result;
}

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
    const first = resolveForwardingRecipients(
      route({
        destinations: [{ email: "next@example.test", verifiedAt }],
      }),
      {
        tenantId: 7,
        messageId: "message-1",
        secret,
      },
    );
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
        audience: ["next@example.test"],
        issuedAt,
        expiresAt,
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
        audience: ["alias@example.test"],
        issuedAt,
        expiresAt,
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

  it("binds a signed hop to its next alias and expires stale proofs", () => {
    const first = resolveForwardingRecipients(route(), {
      tenantId: 7,
      messageId: "message-audience",
      secret,
      now: issuedAt,
    });
    expect(
      verifyForwardingRouteToken(first.routeToken, secret, issuedAt),
    ).toMatchObject({
      audience: ["one@destination.test"],
      issuedAt,
      expiresAt: issuedAt + 900,
    });

    expect(() =>
      resolveForwardingRecipients(route({ address: "other@example.test" }), {
        tenantId: 7,
        messageId: "message-audience",
        secret,
        routeToken: first.routeToken,
        now: issuedAt,
      }),
    ).toThrow("FORWARDING_ROUTE_AUDIENCE_MISMATCH");

    expect(() =>
      verifyForwardingRouteToken(first.routeToken, secret, issuedAt + 901),
    ).toThrow();
  });

  it("rejects malformed signed history before it can reach routing", () => {
    expect(() =>
      createForwardingRouteToken(
        {
          tenantId: 7,
          messageId: "message-1",
          hop: 0,
          history: ["Alias@Example.Test", "alias@example.test"],
          audience: ["alias@example.test"],
          issuedAt,
          expiresAt,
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
          audience: ["alias@example.test"],
          issuedAt,
          expiresAt,
        },
        secret,
      ),
    ).toThrow();
  });

  it("cuts a two-alias loop through DurableSpool and InboundWorker", async () => {
    await withLocalSpool(async (spool, spoolPath) => {
      const table = forwardingTable(["a@example.test", "b@example.test"]);
      const nextByAlias = new Map([
        ["a@example.test", "b@example.test"],
        ["b@example.test", "a@example.test"],
      ]);
      const delivered: string[] = [];

      await spool.enqueue({
        id: "loop-message",
        tenantId: 7,
        recipient: "a@example.test",
        raw: "Subject: loop\r\n\r\nbody",
      });

      await expect(
        runLocalForwardingHop(spool, table, nextByAlias, delivered),
      ).resolves.toEqual({ delivered: 1, rejected: 0 });
      let reopenedSpool = new DurableSpool(spoolPath);
      expect(
        verifyForwardingRouteToken(
          (await reopenedSpool.records())[0]!.routeToken!,
          secret,
        ),
      ).toMatchObject({ hop: 0, history: ["a@example.test"] });
      await expect(
        runLocalForwardingHop(reopenedSpool, table, nextByAlias, delivered),
      ).resolves.toEqual({ delivered: 1, rejected: 0 });
      reopenedSpool = new DurableSpool(spoolPath);
      expect(
        verifyForwardingRouteToken(
          (await reopenedSpool.records())[0]!.routeToken!,
          secret,
        ),
      ).toMatchObject({
        hop: 1,
        history: ["a@example.test", "b@example.test"],
      });

      await expect(
        runLocalForwardingHop(reopenedSpool, table, nextByAlias, delivered),
      ).rejects.toThrow("FORWARDING_LOOP_DETECTED");

      expect(delivered).toEqual(["a@example.test", "b@example.test"]);
      expect(await reopenedSpool.records()).toHaveLength(1);
    });
  });

  it("stops a local forwarding chain at the authenticated hop limit", async () => {
    await withLocalSpool(async (spool, spoolPath) => {
      const aliases = Array.from(
        { length: MAX_FORWARDING_HOPS + 1 },
        (_, index) => `hop-${index}@example.test`,
      );
      const table = forwardingTable(aliases);
      const nextByAlias = new Map(
        aliases.map((alias, index) => [
          alias,
          aliases[index + 1] ?? aliases[0]!,
        ]),
      );
      const delivered: string[] = [];

      await spool.enqueue({
        id: "hop-message",
        tenantId: 7,
        recipient: aliases[0]!,
        raw: "Subject: hops\r\n\r\nbody",
      });

      let activeSpool = spool;
      for (let index = 0; index < MAX_FORWARDING_HOPS; index += 1) {
        await expect(
          runLocalForwardingHop(activeSpool, table, nextByAlias, delivered),
        ).resolves.toEqual({ delivered: 1, rejected: 0 });
        activeSpool = new DurableSpool(spoolPath);
      }
      await expect(
        runLocalForwardingHop(activeSpool, table, nextByAlias, delivered),
      ).rejects.toThrow("FORWARDING_HOP_LIMIT");

      expect(delivered).toHaveLength(MAX_FORWARDING_HOPS);
      expect(await activeSpool.records()).toHaveLength(1);
    });
  });

  it("rejects a forwarded token when the next spool record changes tenant", async () => {
    await withLocalSpool(async (spool) => {
      const table: AliasTable = {
        tenants: {
          "7": { aliases: { "a@example.test": ["destination:a"] } },
          "8": { aliases: { "b@example.test": ["destination:b"] } },
        },
      };
      const nextByAlias = new Map([
        ["a@example.test", "b@example.test"],
        ["b@example.test", "a@example.test"],
      ]);
      const delivered: string[] = [];

      await spool.enqueue({
        id: "tenant-message",
        tenantId: 7,
        recipient: "a@example.test",
        raw: "Subject: tenant\r\n\r\nbody",
      });

      await expect(
        runLocalForwardingHop(
          spool,
          table,
          nextByAlias,
          delivered,
          (message) => ({
            ...message,
            tenantId: 8,
          }),
        ),
      ).resolves.toEqual({ delivered: 1, rejected: 0 });

      await expect(
        runLocalForwardingHop(spool, table, nextByAlias, delivered),
      ).rejects.toThrow("FORWARDING_ROUTE_CONTEXT_MISMATCH");

      expect(delivered).toEqual(["a@example.test"]);
      expect(await spool.records()).toHaveLength(1);
    });
  });

  it("rejects a destination owned by another tenant before delivery", async () => {
    await withLocalSpool(async (spool) => {
      const delivered: string[] = [];
      const worker = new InboundWorker(
        spool,
        {
          tenants: {
            "7": { aliases: { "a@example.test": ["shared-destination"] } },
          },
        },
        new Map([
          [
            "shared-destination",
            {
              id: "shared-destination",
              tenantId: 8,
              deliver: async () => {
                delivered.push("unexpected");
              },
            },
          ],
        ]),
      );

      await spool.enqueue({
        id: "cross-tenant-destination",
        tenantId: 7,
        recipient: "a@example.test",
        raw: "Subject: tenant destination\r\n\r\nbody",
      });

      await expect(worker.runOnce()).rejects.toThrow(
        "INBOUND_DESTINATION_TENANT_MISMATCH",
      );
      expect(delivered).toEqual([]);
      expect(await spool.records()).toHaveLength(1);
    });
  });
});
