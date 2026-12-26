import { describe, expect, it, vi } from "vitest";

import { createSecureHash, verifySecureHash } from "~/server/crypto";
import {
  authenticateSmtpCredential,
  createSmtpCredential,
  decodeSmtpCredentialToken,
  encodeSmtpCredentialToken,
  type SmtpCredentialStore,
} from "./smtp-credential-service";

function record(
  overrides: Partial<{
    id: string;
    teamId: number;
    name: string;
    username: string;
    secretHash: string;
    partialSecret: string;
    lastUsedAt: Date | null;
    revokedAt: Date | null;
  }> = {},
) {
  return {
    id: "cred-1",
    teamId: 7,
    name: "Production submission",
    username: "dz23_7_test",
    secretHash: "",
    partialSecret: "dz23_smtp_abc...",
    lastUsedAt: null,
    revokedAt: null,
    createdAt: new Date("2026-12-14T00:00:00.000Z"),
    updatedAt: new Date("2026-12-14T00:00:00.000Z"),
    ...overrides,
  };
}

describe("SMTP credential service", () => {
  it("signs short-lived SMTP session tokens and rejects tampering or expiry", () => {
    vi.stubEnv(
      "DZ23_SMTP_AUTH_TOKEN",
      "smtp-control-plane-test-token-0123456789",
    );
    const token = encodeSmtpCredentialToken(
      "dz23_7_test",
      "dz23_smtp_test-secret",
    );

    expect(token).toMatch(/^dz23smtp\.v2\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(decodeSmtpCredentialToken(token)).toEqual({
      username: "dz23_7_test",
      secret: "dz23_smtp_test-secret",
    });

    const tampered = `${token.slice(0, -1)}${token.endsWith("a") ? "b" : "a"}`;
    expect(decodeSmtpCredentialToken(tampered)).toBeNull();

    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.now() + 301_000));
    expect(decodeSmtpCredentialToken(token)).toBeNull();
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("creates a one-time secret and persists only its hash", async () => {
    let saved: { secretHash: string; partialSecret: string } | undefined;
    const create = vi.fn().mockImplementation(async ({ data }) => {
      saved = data;
      return { ...record(), ...data };
    });
    const store = {
      smtpCredential: { create },
    } as unknown as SmtpCredentialStore;

    const result = await createSmtpCredential({
      teamId: 7,
      name: " Production submission ",
      store,
    });

    expect(result.secret).toMatch(/^dz23_smtp_[A-Za-z0-9_-]+$/);
    expect(result.credential.name).toBe("Production submission");
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        teamId: 7,
        name: "Production submission",
      }),
    });
    expect(saved).toBeDefined();
    expect(saved!.secretHash).not.toContain(result.secret);
    expect(await verifySecureHash(result.secret, saved!.secretHash)).toBe(true);
    expect(saved!.partialSecret).not.toBe(result.secret);
  });

  it("rejects a wrong or revoked secret and authenticates the correct active one", async () => {
    const secret = "dz23_smtp_test-secret";
    const active = record({ secretHash: await createSecureHash(secret) });
    const findUnique = vi.fn().mockResolvedValue(active);
    const update = vi.fn().mockResolvedValue({});
    const store = {
      smtpCredential: { findUnique, update },
    } as unknown as SmtpCredentialStore;

    await expect(
      authenticateSmtpCredential(active.username, "wrong", store),
    ).resolves.toBeNull();
    await expect(
      authenticateSmtpCredential(active.username, secret, store),
    ).resolves.toEqual({
      id: "cred-1",
      teamId: 7,
      username: active.username,
    });
    findUnique.mockResolvedValue({ ...active, revokedAt: new Date() });
    await expect(
      authenticateSmtpCredential(active.username, secret, store),
    ).resolves.toBeNull();
  });
});
