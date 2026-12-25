import { describe, expect, it, vi } from "vitest";

vi.mock("~/env", () => ({
  env: { NEXTAUTH_SECRET: "test-admin-mfa-master-secret" },
}));

import {
  buildTotpUri,
  consumeRecoveryCode,
  createAdminMfaToken,
  decryptAdminMfaSecret,
  encryptAdminMfaSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  verifyAdminMfaToken,
  verifyTotpCode,
} from "./admin-mfa";

describe("admin MFA cryptographic boundaries", () => {
  it("generates an authenticator URI and verifies a current TOTP code", () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(buildTotpUri(secret, "admin@example.test")).toContain(
      "otpauth://totp/",
    );

    // RFC 6238-compatible code for the deterministic test timestamp.
    expect(verifyTotpCode("JBSWY3DPEHPK3PXP", "282760", 59_000)).toBe(true);
    expect(verifyTotpCode("JBSWY3DPEHPK3PXP", "282761", 59_000)).toBe(false);
  });

  it("encrypts the TOTP secret and rejects tampering", () => {
    const secret = generateTotpSecret();
    const ciphertext = encryptAdminMfaSecret(secret);
    expect(ciphertext).not.toContain(secret);
    expect(decryptAdminMfaSecret(ciphertext)).toBe(secret);
    const [iv, tag, body] = ciphertext.split(".");
    expect(() =>
      decryptAdminMfaSecret(`${iv}.${tag}.${body}tampered`),
    ).toThrow();
  });

  it("consumes recovery codes exactly once", () => {
    const { codes, hashes } = generateRecoveryCodes();
    const remaining = consumeRecoveryCode(codes[0]!, hashes);
    expect(remaining).toHaveLength(9);
    expect(consumeRecoveryCode(codes[0]!, remaining!)).toBeNull();
    expect(consumeRecoveryCode("0000000000", hashes)).toBeNull();
  });

  it("binds the admin MFA grant to the current session and expiry", () => {
    const token = createAdminMfaToken(7, "session-a", 1_700_000_000_000);
    expect(verifyAdminMfaToken(token, 7, "session-a", 1_700_000_001_000)).toBe(
      true,
    );
    expect(verifyAdminMfaToken(token, 8, "session-a", 1_700_000_001_000)).toBe(
      false,
    );
    expect(verifyAdminMfaToken(token, 7, "session-b", 1_700_000_001_000)).toBe(
      false,
    );
    expect(verifyAdminMfaToken(token, 7, "session-a", 1_700_043_200_000)).toBe(
      false,
    );
  });
});
