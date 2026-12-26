import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  startAuthentication: vi.fn(),
  startRegistration: vi.fn(),
}));

vi.mock("@simplewebauthn/browser", () => ({
  startAuthentication: mocks.startAuthentication,
  startRegistration: mocks.startRegistration,
}));

import {
  authenticateWithPasskey,
  completePasskeyStepUp,
  registerPasskey,
} from "~/lib/webauthn";

const originalFetch = globalThis.fetch;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("Passkey browser orchestration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.startAuthentication.mockResolvedValue({ id: "assertion-id" });
    mocks.startRegistration.mockResolvedValue({ id: "registration-id" });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("forwards the server challenge ID through registration verification", async () => {
    const calls: Request[] = [];
    globalThis.fetch = vi.fn(async (input, init) => {
      const request = new Request(
        typeof input === "string" ? new URL(input, "http://localhost") : input,
        init,
      );
      calls.push(request);
      return jsonResponse(
        calls.length === 1
          ? { challenge: "registration-options", challengeId: "challenge-r" }
          : { verified: true },
      );
    });

    await registerPasskey("Meu celular");

    expect(mocks.startRegistration).toHaveBeenCalledWith({
      optionsJSON: { challenge: "registration-options" },
    });
    await expect(calls[1]?.json()).resolves.toEqual({
      response: { id: "registration-id" },
      name: "Meu celular",
      challengeId: "challenge-r",
    });
  });

  it("does not call the authenticator when authentication options fail", async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(jsonResponse({ error: "rate limited" }, 429));

    await expect(authenticateWithPasskey()).rejects.toThrow("rate limited");
    expect(mocks.startAuthentication).not.toHaveBeenCalled();
  });

  it("returns the server-issued step-up token and forwards the action", async () => {
    const calls: Request[] = [];
    globalThis.fetch = vi.fn(async (input, init) => {
      const request = new Request(
        typeof input === "string" ? new URL(input, "http://localhost") : input,
        init,
      );
      calls.push(request);
      return jsonResponse(
        calls.length === 1
          ? { challenge: "step-up-options", challengeId: "challenge-s" }
          : { token: "step-up-token" },
      );
    });

    await expect(completePasskeyStepUp("api_key.create")).resolves.toBe(
      "step-up-token",
    );
    await expect(calls[0]?.json()).resolves.toEqual({
      action: "api_key.create",
    });
    await expect(calls[1]?.json()).resolves.toEqual({
      action: "api_key.create",
      response: { id: "assertion-id" },
      challengeId: "challenge-s",
    });
  });
});
