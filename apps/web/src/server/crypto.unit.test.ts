import { describe, expect, it } from "vitest";

import { createSecureHash, verifySecureHash } from "./crypto";

describe("secure credential hashing", () => {
  it("accepts the original secret and rejects a different secret", async () => {
    const hash = await createSecureHash("correct-secret");

    await expect(verifySecureHash("correct-secret", hash)).resolves.toBe(true);
    await expect(verifySecureHash("wrong-secret", hash)).resolves.toBe(false);
  });

  it("fails closed for malformed or truncated hashes", async () => {
    await expect(verifySecureHash("secret", "")).resolves.toBe(false);
    await expect(verifySecureHash("secret", "missing-separator")).resolves.toBe(
      false,
    );
    await expect(verifySecureHash("secret", "salt:not-hex")).resolves.toBe(
      false,
    );
    await expect(verifySecureHash("secret", "salt:00")).resolves.toBe(false);
  });
});
