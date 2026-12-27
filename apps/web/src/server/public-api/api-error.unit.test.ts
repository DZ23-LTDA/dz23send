import { afterEach, describe, expect, it, vi } from "vitest";

const { mockError } = vi.hoisted(() => ({
  mockError: vi.fn(),
}));

vi.mock("../logger/log", () => ({
  logger: { error: mockError },
}));

import { handleError } from "./api-error";

function context() {
  return {
    json: vi.fn(
      (_body: unknown, init: { status: number }) =>
        new Response(null, { status: init.status }),
    ),
  } as never;
}

describe("public API error boundary", () => {
  afterEach(() => {
    mockError.mockReset();
  });

  it("does not forward sensitive values from an unhandled error to logs", () => {
    const error = new Error(
      "provider alice@example.com rejected card 4111 1111 1111 1111 bearer sk_live_secret",
    );
    error.cause = {
      authorization: "Bearer sk_live_nested_secret",
      email: "nested@example.com",
    };

    handleError(error, context());

    expect(mockError).toHaveBeenCalledOnce();
    const serialized = JSON.stringify(mockError.mock.calls[0]);
    expect(serialized).toContain("[REDACTED_EMAIL]");
    expect(serialized).toContain("[REDACTED_CARD]");
    expect(serialized).toContain("bearer [REDACTED]");
    expect(serialized).not.toContain("alice@example.com");
    expect(serialized).not.toContain("4111 1111 1111 1111");
    expect(serialized).not.toContain("sk_live_secret");
    expect(serialized).not.toContain("sk_live_nested_secret");
    expect(serialized).not.toContain("nested@example.com");
  });
});
