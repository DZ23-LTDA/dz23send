import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getServerAuthSession: vi.fn(),
  db: {
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("~/server/auth", () => ({
  getServerAuthSession: mocks.getServerAuthSession,
}));
vi.mock("~/server/db", () => ({ db: mocks.db }));

import { GET, POST } from "~/app/api/auth/passkeys/onboarding/route";

describe("passkey onboarding HTTP boundary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getServerAuthSession.mockResolvedValue({ user: { id: 7 } });
    mocks.db.user.update.mockResolvedValue({});
  });

  it("rejects unauthenticated reads and writes", async () => {
    mocks.getServerAuthSession.mockResolvedValue(null);

    expect((await GET()).status).toBe(401);
    expect((await POST()).status).toBe(401);
    expect(mocks.db.user.findUnique).not.toHaveBeenCalled();
    expect(mocks.db.user.update).not.toHaveBeenCalled();
  });

  it("does not advertise enrollment for an unverified account", async () => {
    mocks.db.user.findUnique.mockResolvedValue({
      emailVerified: null,
      passkeyOnboardingDismissedAt: null,
    });

    const response = await GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ pending: false });
  });

  it("advertises enrollment only for a verified account that has not dismissed it", async () => {
    mocks.db.user.findUnique.mockResolvedValue({
      emailVerified: new Date("2026-12-26T12:00:00.000Z"),
      passkeyOnboardingDismissedAt: null,
    });

    const response = await GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ pending: true });
  });

  it("records an explicit dismissal for the authenticated user", async () => {
    const response = await POST();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ dismissed: true });
    expect(mocks.db.user.update).toHaveBeenCalledWith({
      where: { id: 7 },
      data: { passkeyOnboardingDismissedAt: expect.any(Date) },
    });
  });
});
