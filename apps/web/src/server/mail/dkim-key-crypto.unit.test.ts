import { describe, expect, it } from "vitest";
import {
  decryptDkimPrivateKey,
  encryptDkimPrivateKey,
} from "./dkim-key-crypto";

const privateKey =
  "-----BEGIN PRIVATE KEY-----\nsynthetic-dkim-key\n-----END PRIVATE KEY-----";

describe("DKIM key encryption", () => {
  it("round-trips private material without storing it in plaintext", () => {
    const ciphertext = encryptDkimPrivateKey(
      privateKey,
      "fixture-dkim-master-key-with-32-chars",
    );
    expect(ciphertext).not.toContain(privateKey);
    expect(decryptDkimPrivateKey(ciphertext, "fixture-dkim-master-key-with-32-chars")).toBe(
      privateKey,
    );
  });

  it("uses a fresh authenticated ciphertext and rejects tampering", () => {
    const masterKey = "fixture-dkim-master-key-with-32-chars";
    const first = encryptDkimPrivateKey(privateKey, masterKey);
    const second = encryptDkimPrivateKey(privateKey, masterKey);
    expect(second).not.toBe(first);
    const parts = second.split(".");
    const authTag = parts[2]!;
    const last = authTag.slice(-1);
    parts[2] = `${authTag.slice(0, -1)}${last === "a" ? "b" : "a"}`;
    expect(() => decryptDkimPrivateKey(parts.join("."), masterKey)).toThrow();
  });

  it("fails closed for weak masters and invalid material", () => {
    expect(() => encryptDkimPrivateKey(privateKey, "short")).toThrow("32");
    expect(() => encryptDkimPrivateKey("not-a-key", "fixture-dkim-master-key-with-32-chars")).toThrow(
      "private key",
    );
  });
});
