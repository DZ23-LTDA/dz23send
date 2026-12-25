import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockEnv, mockSession, mockIsPlatformAdmin, mockDb, mockRateLimit } =
  vi.hoisted(() => ({
    mockEnv: {
      NEXTAUTH_SECRET: "test-admin-mfa-master-secret",
      NODE_ENV: "test",
    },
    mockSession: vi.fn(),
    mockIsPlatformAdmin: vi.fn(),
    mockDb: {
      adminMfa: {
        findUnique: vi.fn(),
        update: vi.fn(),
        upsert: vi.fn(),
      },
    },
    mockRateLimit: vi.fn(),
  }));

vi.mock("~/env", () => ({ env: mockEnv }));
vi.mock("~/server/auth", () => ({
  getServerAuthSession: mockSession,
}));
vi.mock("~/server/platform-admin", () => ({
  isPlatformAdmin: mockIsPlatformAdmin,
}));
vi.mock("~/server/db", () => ({ db: mockDb }));
vi.mock("~/server/admin-mfa-rate-limit", () => ({
  enforceAdminMfaRateLimit: mockRateLimit,
}));

import { POST } from "~/app/api/admin/mfa/route";
import {
  encryptAdminMfaSecret,
  generateRecoveryCodes,
} from "~/server/admin-mfa";

const session = {
  user: { id: 7, email: "admin@example.test" },
};

function request(body: unknown) {
  return new Request("http://localhost/api/admin/mfa", {
    method: "POST",
    headers: {
      cookie: "next-auth.session-token=session-a",
      "content-type": "application/json",
      "x-forwarded-for": "127.0.0.1",
    },
    body: JSON.stringify(body),
  });
}

describe("admin MFA HTTP boundary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSession.mockResolvedValue(session);
    mockIsPlatformAdmin.mockResolvedValue(true);
    mockRateLimit.mockResolvedValue(null);
  });

  it("rejects a signed-in user who is not a platform admin", async () => {
    mockIsPlatformAdmin.mockResolvedValue(false);

    const response = await POST(request({ action: "enroll" }));

    expect(response.status).toBe(401);
    expect(mockDb.adminMfa.upsert).not.toHaveBeenCalled();
  });

  it("fails closed when the shared MFA limiter rejects the request", async () => {
    mockRateLimit.mockResolvedValue(
      Response.json({ error: { code: "RATE_LIMITED" } }, { status: 429 }),
    );

    const response = await POST(request({ action: "verify", code: "123456" }));

    expect(response.status).toBe(429);
    expect(mockDb.adminMfa.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an invalid code without changing enrollment state", async () => {
    mockDb.adminMfa.findUnique.mockResolvedValue({
      enabledAt: new Date(),
      secretCiphertext: encryptAdminMfaSecret("JBSWY3DPEHPK3PXP"),
      recoveryCodeHashes: [],
    });

    const response = await POST(request({ action: "verify", code: "000000" }));

    expect(response.status).toBe(401);
    expect(mockDb.adminMfa.update).not.toHaveBeenCalled();
  });

  it("consumes a valid recovery code and never accepts it twice", async () => {
    const recovery = generateRecoveryCodes();
    mockDb.adminMfa.findUnique.mockResolvedValue({
      enabledAt: new Date(),
      secretCiphertext: encryptAdminMfaSecret("JBSWY3DPEHPK3PXP"),
      recoveryCodeHashes: recovery.hashes,
    });
    mockDb.adminMfa.update.mockResolvedValue({});

    const first = await POST(
      request({ action: "verify", code: recovery.codes[0] }),
    );
    expect(first.status).toBe(200);
    expect(mockDb.adminMfa.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { recoveryCodeHashes: expect.any(Array) },
      }),
    );
    expect(
      mockDb.adminMfa.update.mock.calls[0]?.[0]?.data.recoveryCodeHashes,
    ).toHaveLength(9);

    mockDb.adminMfa.findUnique.mockResolvedValue({
      enabledAt: new Date(),
      secretCiphertext: encryptAdminMfaSecret("JBSWY3DPEHPK3PXP"),
      recoveryCodeHashes: recovery.hashes.slice(1),
    });
    const second = await POST(
      request({ action: "verify", code: recovery.codes[0] }),
    );
    expect(second.status).toBe(401);
  });
});
