import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export function newChallenge(): string {
  return randomBytes(32).toString("base64url");
}

export function hashOpaqueToken(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function constantTimeStringEqual(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function randomOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}
