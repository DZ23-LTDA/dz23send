import { describe, expect, it } from "vitest";
import { loggerOptions } from "./log";
import { safeErrorDetails } from "~/server/observability/safe-error";

describe("structured logger sanitization", () => {
  it.each(["err", "error"])(
    "sanitizes the %s serializer before a legacy log call can emit it",
    (field) => {
      const serializer = loggerOptions.serializers?.[field];
      expect(serializer).toBeTypeOf("function");

      const serialized = serializer?.(
        new Error(
          "provider alice@example.com card 4111 1111 1111 1111 bearer sk_live_logger_secret",
        ),
      );
      const text = JSON.stringify(serialized);

      expect(text).toContain("[REDACTED_EMAIL]");
      expect(text).toContain("[REDACTED_CARD]");
      expect(text).toContain("bearer [REDACTED]");
      expect(text).not.toContain("alice@example.com");
      expect(text).not.toContain("4111 1111 1111 1111");
      expect(text).not.toContain("sk_live_logger_secret");
    },
  );

  it("sanitizes the structured details used by request-boundary logging", () => {
    const details = safeErrorDetails(
      new Error(
        "request failed for alice@example.com with bearer sk_live_trpc_secret",
      ),
    );
    const text = JSON.stringify(details);

    expect(text).toContain("[REDACTED_EMAIL]");
    expect(text).toContain("bearer [REDACTED]");
    expect(text).not.toContain("alice@example.com");
    expect(text).not.toContain("sk_live_trpc_secret");
  });
});
