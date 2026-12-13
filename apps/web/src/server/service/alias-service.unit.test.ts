import { describe, expect, it } from "vitest";
import {
  FORWARDING_TOKEN_TTL_MS,
  isForwardingTokenExpired,
} from "./alias-service";

describe("forwarding destination verification", () => {
  it("expires tokens at the boundary and when no expiry is stored", () => {
    const now = Date.parse("2026-12-13T12:00:00.000Z");
    const expiresAt = new Date(now + FORWARDING_TOKEN_TTL_MS);

    expect(isForwardingTokenExpired(expiresAt, now)).toBe(false);
    expect(isForwardingTokenExpired(expiresAt, expiresAt.getTime())).toBe(true);
    expect(isForwardingTokenExpired(null, now)).toBe(true);
  });
});
