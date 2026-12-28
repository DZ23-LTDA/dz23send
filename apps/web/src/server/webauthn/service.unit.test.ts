import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  db: {
    user: { findUnique: vi.fn() },
    passkeyCredential: { findMany: vi.fn() },
    webAuthnChallenge: { create: vi.fn() },
  },
  createRegistrationOptions: vi.fn(),
}));

vi.mock("~/server/db", () => ({ db: mocks.db }));
vi.mock("~/server/webauthn/options", () => ({
  createRegistrationOptions: mocks.createRegistrationOptions,
  createAuthenticationOptions: vi.fn(),
}));

import {
  beginRegistration,
  shouldUseSecureSessionCookie,
} from "~/server/webauthn/service";

describe("WebAuthn registration account boundary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.db.passkeyCredential.findMany.mockResolvedValue([]);
    mocks.createRegistrationOptions.mockResolvedValue({
      challenge: "challenge-a",
      rp: { name: "DZ23SEND", id: "localhost" },
      user: { id: "7", name: "verified@example.test", displayName: "Verified" },
    });
    mocks.db.webAuthnChallenge.create.mockResolvedValue({
      id: "challenge-row",
    });
  });

  it("rejects a session email that is not verified in the database", async () => {
    mocks.db.user.findUnique.mockResolvedValue({
      email: "unverified@example.test",
      emailVerified: null,
      name: "Unverified",
    });

    await expect(
      beginRegistration({
        id: 7,
        email: "unverified@example.test",
        name: "Unverified",
      }),
    ).rejects.toThrow("A verified email is required");

    expect(mocks.db.passkeyCredential.findMany).not.toHaveBeenCalled();
    expect(mocks.db.webAuthnChallenge.create).not.toHaveBeenCalled();
    expect(mocks.createRegistrationOptions).not.toHaveBeenCalled();
  });

  it("uses the verified database identity rather than session-provided email data", async () => {
    mocks.db.user.findUnique.mockResolvedValue({
      email: "verified@example.test",
      emailVerified: new Date("2026-12-26T12:00:00.000Z"),
      name: "Verified User",
    });

    const result = await beginRegistration({
      id: 7,
      email: "spoofed@example.test",
      name: "Spoofed Name",
    });

    expect(mocks.createRegistrationOptions).toHaveBeenCalledWith({
      userId: 7,
      userName: "verified@example.test",
      displayName: "Verified User",
      credentials: [],
    });
    expect(mocks.db.webAuthnChallenge.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 7,
        challenge: "challenge-a",
        type: "REGISTRATION",
      }),
    });
    expect(result).toEqual({
      challenge: "challenge-a",
      rp: { name: "DZ23SEND", id: "localhost" },
      user: { id: "7", name: "verified@example.test", displayName: "Verified" },
      challengeId: "challenge-row",
    });
  });
});

describe("WebAuthn session cookie security", () => {
  it("follows the configured auth URL instead of NODE_ENV", () => {
    expect(shouldUseSecureSessionCookie("http://localhost:3000")).toBe(false);
    expect(shouldUseSecureSessionCookie("https://app.example.test")).toBe(true);
  });

  it("fails closed when the configured URL is invalid", () => {
    expect(shouldUseSecureSessionCookie("not a url")).toBe(true);
  });
});
