import { afterEach, describe, expect, it, vi } from "vitest";

const { mockError } = vi.hoisted(() => ({
  mockError: vi.fn(),
}));

vi.mock("../logger/log", () => ({
  logger: { error: mockError },
}));

import { logPublicApiFailure } from "./logging";

describe("public API logging boundary", () => {
  afterEach(() => mockError.mockReset());

  it("redacts sensitive authentication failure data before logging", () => {
    logPublicApiFailure(
      new Error(
        "failed for bob@example.com with card 4111 1111 1111 1111 and bearer sk_live_public_api",
      ),
      "Authentication failed",
    );

    expect(mockError).toHaveBeenCalledOnce();
    const serialized = JSON.stringify(mockError.mock.calls[0]);
    expect(serialized).toContain("[REDACTED_EMAIL]");
    expect(serialized).toContain("[REDACTED_CARD]");
    expect(serialized).toContain("bearer [REDACTED]");
    expect(serialized).not.toContain("bob@example.com");
    expect(serialized).not.toContain("4111 1111 1111 1111");
    expect(serialized).not.toContain("sk_live_public_api");
  });
});
