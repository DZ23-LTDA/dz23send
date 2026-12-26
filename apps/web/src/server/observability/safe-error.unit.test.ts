import { describe, expect, it, vi } from "vitest";
import {
  safeErrorMessage,
  safeUrlLogContext,
  sanitizeError,
  sanitizeLogValue,
} from "./safe-error";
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

  it("redacts PII embedded in free-form error text", () => {
    const result = sanitizeError(
      new Error(
        "Falha para alice@example.com, telefone (11) 99999-9999, " +
          "cartão 4111 1111 1111 1111 e IBAN BR1500000000000000000000000",
      ),
    );

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("alice@example.com");
    expect(serialized).not.toContain("99999-9999");
    expect(serialized).not.toContain("4111 1111 1111 1111");
    expect(serialized).not.toContain("BR1500000000000000000000000");
    expect(serialized).toContain("[REDACTED_EMAIL]");
    expect(serialized).toContain("[REDACTED_PHONE]");
    expect(serialized).toContain("[REDACTED_CARD]");
    expect(serialized).toContain("[REDACTED_IBAN]");
  });

  it("keeps URL credentials and query secrets out of log context", () => {
    const result = safeUrlLogContext(
      "https://user:password@example.com/callback?token=secret",
    );

    expect(result).toEqual({ protocol: "https:", host: "example.com" });
    expect(JSON.stringify(result)).not.toContain("password");
    expect(JSON.stringify(result)).not.toContain("secret");
  });

  it("sanitizes non-Error values before they are persisted as error text", () => {
    expect(safeErrorMessage("token=raw-secret alice@example.com")).toBe(
      "token=[REDACTED] [REDACTED_EMAIL]",
    );
  });
});
