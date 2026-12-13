import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyRouteSnapshotEnvelope } from "./route-snapshot.js";

const secret = "s".repeat(32);
const snapshot = { tenants: { "7": { aliases: { "alias@example.test": ["destination-1"] } } } };

function envelope(overrides: Record<string, unknown> = {}) {
  const version = createHmac("sha256", secret).update(JSON.stringify(snapshot)).digest("hex");
  const generatedAt = "2026-12-13T12:00:00.000Z";
  const payload = JSON.stringify({ version, generatedAt, snapshot });
  const signature = createHmac("sha256", secret).update(payload).digest("hex");
  return { version, generatedAt, snapshot, signature, ...overrides };
}

describe("inbound route snapshot verification", () => {
  it("accepts a fresh signed snapshot", () => {
    expect(verifyRouteSnapshotEnvelope(envelope(), secret, Date.parse("2026-12-13T12:01:00.000Z"))).toEqual(snapshot);
  });

  it("rejects tampering, stale snapshots, and wrong secrets", () => {
    expect(() => verifyRouteSnapshotEnvelope(envelope({ snapshot: { tenants: {} } }), secret, Date.parse("2026-12-13T12:01:00.000Z"))).toThrow("INVALID_ROUTE_SNAPSHOT_SIGNATURE");
    expect(() => verifyRouteSnapshotEnvelope(envelope(), secret, Date.parse("2026-12-13T12:06:00.000Z"))).toThrow("STALE_ROUTE_SNAPSHOT");
    expect(() => verifyRouteSnapshotEnvelope(envelope(), "t".repeat(32), Date.parse("2026-12-13T12:01:00.000Z"))).toThrow("INVALID_ROUTE_SNAPSHOT_SIGNATURE");
  });
});
