import { createHmac, timingSafeEqual } from "node:crypto";
import type { AliasTable } from "./index.js";

export type RouteSnapshotEnvelope = {
  version: string;
  generatedAt: string;
  snapshot: AliasTable;
  signature: string;
};

function signedPayload(envelope: Omit<RouteSnapshotEnvelope, "signature">) {
  return JSON.stringify(envelope);
}

export function verifyRouteSnapshotEnvelope(
  input: unknown,
  secret: string,
  now = Date.now(),
  maxAgeMs = 5 * 60 * 1000,
): AliasTable {
  if (!input || typeof input !== "object") throw new Error("INVALID_ROUTE_SNAPSHOT");
  const envelope = input as Partial<RouteSnapshotEnvelope>;
  if (
    typeof envelope.version !== "string" ||
    typeof envelope.generatedAt !== "string" ||
    typeof envelope.signature !== "string" ||
    !envelope.snapshot ||
    typeof envelope.snapshot !== "object"
  ) {
    throw new Error("INVALID_ROUTE_SNAPSHOT");
  }
  const generatedAt = Date.parse(envelope.generatedAt);
  if (!Number.isFinite(generatedAt) || now - generatedAt < 0 || now - generatedAt > maxAgeMs) {
    throw new Error("STALE_ROUTE_SNAPSHOT");
  }
  if (!envelope.snapshot.tenants || typeof envelope.snapshot.tenants !== "object") {
    throw new Error("INVALID_ROUTE_SNAPSHOT");
  }
  const payload = {
    version: envelope.version,
    generatedAt: envelope.generatedAt,
    snapshot: envelope.snapshot,
  } satisfies Omit<RouteSnapshotEnvelope, "signature">;
  const expected = createHmac("sha256", secret).update(signedPayload(payload)).digest("hex");
  const provided = Buffer.from(envelope.signature, "utf8");
  const expectedBuffer = Buffer.from(expected, "utf8");
  if (provided.length !== expectedBuffer.length || !timingSafeEqual(provided, expectedBuffer)) {
    throw new Error("INVALID_ROUTE_SNAPSHOT_SIGNATURE");
  }
  const version = createHmac("sha256", secret)
    .update(JSON.stringify(envelope.snapshot))
    .digest("hex");
  if (version !== envelope.version) throw new Error("INVALID_ROUTE_SNAPSHOT_VERSION");
  return envelope.snapshot;
}
