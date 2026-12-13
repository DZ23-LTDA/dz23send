import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DurableQuarantine } from "./quarantine.js";

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "dz23-quarantine-"));
  roots.push(root);
  return new DurableQuarantine(join(root, "quarantine.json"));
}

const input = {
  tenantId: 7,
  recipient: "alias@example.test",
  remoteAddress: "127.0.0.1",
  mailFrom: "sender@example.test",
  raw: "Subject: quarantine\r\n\r\nbody",
};

describe("durable inbound quarantine", () => {
  it("is atomic and idempotent for the same decision", async () => {
    const quarantine = await fixture();
    const [first, second] = await Promise.all([
      quarantine.enqueue(input, "rspamd score", "2026-12-13T00:00:00.000Z"),
      quarantine.enqueue(input, "rspamd score", "2026-12-13T00:00:00.000Z"),
    ]);
    expect(first.id).toBe(second.id);
    expect(await quarantine.records()).toHaveLength(1);
  });

  it("takes one record durably for a later release or re-scan", async () => {
    const quarantine = await fixture();
    const record = await quarantine.enqueue(input, "malware suspicion");
    await expect(quarantine.take(record.id)).resolves.toMatchObject({ id: record.id, reason: "malware suspicion" });
    await expect(quarantine.records()).resolves.toEqual([]);
    await expect(quarantine.take(record.id)).rejects.toThrow("QUARANTINE_RECORD_NOT_FOUND");
  });

  it("keeps the record when release delivery fails and removes it after success", async () => {
    const quarantine = await fixture();
    const record = await quarantine.enqueue(input, "manual review");
    await expect(quarantine.release(record.id, async () => { throw new Error("temporary delivery failure"); })).rejects.toThrow("temporary delivery failure");
    await expect(quarantine.records()).resolves.toHaveLength(1);
    await expect(quarantine.release(record.id, async () => undefined)).resolves.toMatchObject({ id: record.id });
    await expect(quarantine.records()).resolves.toEqual([]);
  });

  it("rejects invalid and oversized records", async () => {
    const quarantine = await fixture();
    await expect(quarantine.enqueue({ ...input, tenantId: 0 }, "bad")).rejects.toThrow("INVALID_QUARANTINE_RECORD");
    await expect(quarantine.enqueue({ ...input, raw: "x".repeat(25 * 1024 * 1024 + 1) }, "too big")).rejects.toThrow("QUARANTINE_MESSAGE_TOO_LARGE");
  });
});
