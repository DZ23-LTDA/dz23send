import { describe, expect, it } from "vitest";
import { mintSrsAddress, verifySrsAddress, type SrsSecret } from "./srs.js";

const current: SrsSecret = { id: "current", value: "local-test-secret-0123456789" };
const previous: SrsSecret = { id: "previous", value: "previous-test-secret-012345", activeFrom: 900 };

describe("local SRS envelope core", () => {
  it("mints and verifies a tenant-bound sender envelope", () => {
    const address = mintSrsAddress({ originalSender: "Sender@Example.Test", tenantId: 7, forwardingDomain: "forward.example.test", secrets: [current], now: 1_000 });
    expect(verifySrsAddress({ address, tenantId: 7, forwardingDomain: "forward.example.test", secrets: [current], now: 1_100 })).toMatchObject({
      originalSender: "sender@example.test",
      tenantId: 7,
      secretId: "current",
      issuedAt: 1_000,
    });
  });

  it("rejects tampering and cross-tenant replay", () => {
    const address = mintSrsAddress({ originalSender: "sender@example.test", tenantId: 7, forwardingDomain: "forward.example.test", secrets: [current], now: 1_000 });
    const tampered = address.replace(/(SRS0=7=1000=current=.)/, "$1x");
    expect(() => verifySrsAddress({ address: tampered, tenantId: 7, forwardingDomain: "forward.example.test", secrets: [current], now: 1_001 })).toThrow("INVALID_SRS_SIGNATURE");
    expect(() => verifySrsAddress({ address, tenantId: 8, forwardingDomain: "forward.example.test", secrets: [current], now: 1_001 })).toThrow("SRS_EXPIRED_OR_INVALID_TIME");
  });

  it("supports verification during secret rotation and rejects expired secrets", () => {
    const address = mintSrsAddress({ originalSender: "sender@example.test", tenantId: 7, forwardingDomain: "forward.example.test", secrets: [previous, current], now: 1_000 });
    expect(verifySrsAddress({ address, tenantId: 7, forwardingDomain: "forward.example.test", secrets: [previous, current], now: 1_001 }).secretId).toBe("previous");
    expect(() => verifySrsAddress({ address, tenantId: 7, forwardingDomain: "forward.example.test", secrets: [{ ...previous, expiresAt: 999 }, current], now: 1_001 })).toThrow("UNKNOWN_SRS_SECRET");
  });

  it("carries an authenticated opaque correlation token for forwarding bounces", () => {
    const address = mintSrsAddress({
      originalSender: "sender@example.test",
      tenantId: 7,
      forwardingDomain: "forward.example.test",
      secrets: [current],
      correlationId: "inbound-message-42",
      now: 1_000,
    });

    expect(address).not.toContain("inbound-message-42");
    expect(
      verifySrsAddress({
        address,
        tenantId: 7,
        forwardingDomain: "forward.example.test",
        secrets: [current],
        now: 1_001,
      }),
    ).toMatchObject({
      originalSender: "sender@example.test",
      correlationId: "inbound-message-42",
    });

    const tampered = address.replace(/=([^=]+)@forward\.example\.test$/, "=YWJj@forward.example.test");
    expect(() =>
      verifySrsAddress({
        address: tampered,
        tenantId: 7,
        forwardingDomain: "forward.example.test",
        secrets: [current],
        now: 1_001,
      }),
    ).toThrow("INVALID_SRS_SIGNATURE");
  });

  it("collapses an authenticated nested SRS sender before the next hop", () => {
    const firstHop = mintSrsAddress({
      originalSender: "sender@example.test",
      tenantId: 7,
      forwardingDomain: "forward.example.test",
      secrets: [current],
      correlationId: "first-hop-message",
      now: 1_000,
    });
    const secondHop = mintSrsAddress({
      originalSender: firstHop,
      tenantId: 7,
      forwardingDomain: "forward.example.test",
      secrets: [current],
      correlationId: "second-hop-message",
      now: 1_001,
    });

    expect(Buffer.byteLength(secondHop, "utf8")).toBeLessThanOrEqual(254);
    expect(verifySrsAddress({
      address: secondHop,
      tenantId: 7,
      forwardingDomain: "forward.example.test",
      secrets: [current],
      now: 1_002,
    })).toMatchObject({
      originalSender: "sender@example.test",
      correlationId: "second-hop-message",
    });
  });

  it("enforces time bounds and input validation", () => {
    const address = mintSrsAddress({ originalSender: "sender@example.test", tenantId: 7, forwardingDomain: "forward.example.test", secrets: [current], now: 1_000 });
    expect(() => verifySrsAddress({ address, tenantId: 7, forwardingDomain: "forward.example.test", secrets: [current], now: 1_000 + 604_801 })).toThrow("SRS_EXPIRED_OR_INVALID_TIME");
    expect(() => mintSrsAddress({ originalSender: "invalid", tenantId: 7, forwardingDomain: "forward.example.test", secrets: [current], now: 1_000 })).toThrow("INVALID_SRS_SENDER");
  });
});
