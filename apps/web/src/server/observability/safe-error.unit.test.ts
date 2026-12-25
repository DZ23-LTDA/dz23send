import { describe, expect, it, vi } from "vitest";
import { sanitizeError, sanitizeLogValue } from "./safe-error";
describe("safe observability values", () => {
  it("removes secrets and message content from nested error context", () => {
    const result = sanitizeLogValue({
      password: "bank-pass",
      nested: { body: "sensitive message" },
      teamId: 9,
    });
    expect(JSON.stringify(result)).not.toContain("bank-pass");
    expect(JSON.stringify(result)).not.toContain("sensitive message");
    expect(result).toMatchObject({ teamId: 9 });
  });
  it("redacts bearer tokens and omits production stack traces", () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      const result = sanitizeError(
        new Error("Authorization: Bearer top-secret"),
      );
      expect(JSON.stringify(result)).not.toContain("top-secret");
      expect(result).not.toHaveProperty("stack");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
