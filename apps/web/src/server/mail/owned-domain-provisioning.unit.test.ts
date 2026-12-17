import { describe, expect, it } from "vitest";
import { decryptDkimPrivateKey } from "./dkim-key-crypto";
import { provisionOwnedDomainDkim } from "./owned-domain-provisioning";

describe("owned domain DKIM provisioning", () => {
  it("persists only encrypted private material for a tenant-scoped key", () => {
    const masterKey = "fixture-owned-dkim-master-key-with-32-chars";
    const result = provisionOwnedDomainDkim({
      teamId: 7,
      domain: "example.test",
      masterKey,
    });

    expect(result).toMatchObject({ selector: "dz23", version: 1 });
    expect(result.publicKey).toMatch(/^[A-Za-z0-9+/=]+$/);
    expect(result.privateKeyCiphertext).toMatch(
      /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\./,
    );
    expect(
      decryptDkimPrivateKey(result.privateKeyCiphertext, masterKey),
    ).toContain("BEGIN PRIVATE KEY");
    expect(result.privateKeyCiphertext).not.toContain("BEGIN PRIVATE KEY");
  });

  it("rejects a missing or weak secret before a key can be persisted", () => {
    expect(() =>
      provisionOwnedDomainDkim({
        teamId: 7,
        domain: "example.test",
        masterKey: "too-short",
      }),
    ).toThrow("DKIM master key must be at least 32 characters");
  });
});
