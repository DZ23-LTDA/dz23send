import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  env: { AUTH_EMAIL_RATE_LIMIT: 5 },
  enforceIpRateLimit: vi.fn(),
  beginAuthentication: vi.fn(),
}));

vi.mock("~/env", () => ({ env: mocks.env }));
vi.mock("~/server/auth-email-rate-limit", () => ({
  enforceEmailSignInIpRateLimit: mocks.enforceIpRateLimit,
}));
vi.mock("~/server/webauthn/service", () => ({
  beginAuthentication: mocks.beginAuthentication,
}));

import { POST } from "~/app/api/auth/passkeys/authenticate/options/route";

function request() {
  return new Request(
    "http://localhost/api/auth/passkeys/authenticate/options",
    {
      method: "POST",
      headers: { "x-forwarded-for": "127.0.0.1" },
    },
  );
}

describe("passkey authentication challenge rate limit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.enforceIpRateLimit.mockResolvedValue(null);
    mocks.beginAuthentication.mockResolvedValue({
      challenge: "challenge-a",
      challengeId: "row-a",
    });
  });

  it("fails closed with the limiter response and does not create a challenge", async () => {
    const limited = Response.json(
      { error: { code: "RATE_LIMITED" } },
      { status: 429 },
    );
    mocks.enforceIpRateLimit.mockResolvedValue(limited);

    const response = await POST(request());

    expect(response.status).toBe(429);
    expect(mocks.enforceIpRateLimit).toHaveBeenCalledWith(
      expect.any(Request),
      5,
    );
    expect(mocks.beginAuthentication).not.toHaveBeenCalled();
  });

  it("creates an authentication challenge only after the limiter allows it", async () => {
    const response = await POST(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      challenge: "challenge-a",
      challengeId: "row-a",
    });
    expect(mocks.beginAuthentication).toHaveBeenCalledOnce();
  });
});
