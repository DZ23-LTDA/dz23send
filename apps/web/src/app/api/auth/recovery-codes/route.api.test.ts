import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockSession, mockGenerate } = vi.hoisted(() => ({
  mockSession: vi.fn(),
  mockGenerate: vi.fn(),
}));

vi.mock("~/server/auth", () => ({ getServerAuthSession: mockSession }));
vi.mock("~/server/webauthn/service", () => ({
  generateUserRecoveryCodes: mockGenerate,
}));

import { POST } from "~/app/api/auth/recovery-codes/route";

describe("recovery-codes HTTP boundary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSession.mockResolvedValue({ user: { id: 42 } });
  });

  it("does not expose internal error details to the browser", async () => {
    mockGenerate.mockRejectedValue(
      new Error(
        "database password=secret-value bearer sk_live_recovery_internal alice@example.test",
      ),
    );

    const response = await POST();
    const body = (await response.json()) as { error?: string };

    expect(response.status).toBe(400);
    expect(body).toEqual({ error: "Unable to generate recovery codes" });
    expect(JSON.stringify(body)).not.toContain("secret-value");
    expect(JSON.stringify(body)).not.toContain("sk_live_recovery_internal");
    expect(JSON.stringify(body)).not.toContain("alice@example.test");
  });

  it("keeps the unauthenticated boundary closed", async () => {
    mockSession.mockResolvedValue(null);

    const response = await POST();
    expect(response.status).toBe(401);
    expect(mockGenerate).not.toHaveBeenCalled();
  });
});
