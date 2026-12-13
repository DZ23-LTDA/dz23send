import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  DurableSpool,
  InboundWorker,
  routeRecipient,
  type AliasTable,
  type InboundMessage,
} from "./index.js";

const roots: string[] = [];
const table: AliasTable = {
  tenants: {
    "7": {
      aliases: { "alias@example.test": ["dest-a"] },
      catchAll: ["dest-catchall"],
      catchAllEnabled: false,
    },
  },
};

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "dz23-inbound-"));
  roots.push(root);
  return { root, spool: new DurableSpool(join(root, "spool.json")) };
}

function message(overrides: Partial<InboundMessage> = {}): InboundMessage {
  return { id: "m1", tenantId: 7, recipient: "alias@example.test", raw: "Subject: test\r\n\r\nbody", ...overrides };
}

describe("inbound routing and durable spool", () => {
  it("resolves exact aliases per tenant and keeps catch-all disabled by default", () => {
    expect(routeRecipient(7, " Alias@Example.Test ", table)).toEqual(["dest-a"]);
    expect(routeRecipient(8, "alias@example.test", table)).toEqual([]);
    expect(routeRecipient(7, "unknown@example.test", table)).toEqual([]);
  });

  it("delivers each destination once and leaves failed work durable", async () => {
    const { spool } = await fixture();
    const delivered: string[] = [];
    await spool.enqueue(message());
    const worker = new InboundWorker(
      spool,
      { tenants: { "7": { aliases: { "alias@example.test": ["a", "b"] } } } },
      new Map([
        ["a", { id: "a", tenantId: 7, deliver: async () => { delivered.push("a"); } }],
        ["b", { id: "b", tenantId: 7, deliver: async () => { throw new Error("temporary"); } }],
      ]),
    );

    await expect(worker.runOnce()).rejects.toThrow("temporary");
    expect(delivered).toEqual(["a"]);
    expect((await spool.records())[0]?.deliveredDestinationIds).toEqual(["a"]);
  });

  it("rejects cross-tenant destinations and removes unknown recipients", async () => {
    const { spool } = await fixture();
    await spool.enqueue(message());
    const worker = new InboundWorker(
      spool,
      { tenants: { "7": { aliases: { "alias@example.test": ["a"] } } } },
      new Map([["a", { id: "a", tenantId: 8, deliver: async () => undefined }]]),
    );
    await expect(worker.runOnce()).rejects.toThrow("INBOUND_DESTINATION_TENANT_MISMATCH");
    expect((await spool.records()).length).toBe(1);

    const rejectedSpool = await fixture();
    await rejectedSpool.spool.enqueue(message({ id: "unknown", recipient: "missing@example.test" }));
    const rejectedWorker = new InboundWorker(rejectedSpool.spool, table, new Map());
    await expect(rejectedWorker.runOnce()).resolves.toEqual({ delivered: 0, rejected: 1 });
    expect(await rejectedSpool.spool.records()).toEqual([]);
  });
});
