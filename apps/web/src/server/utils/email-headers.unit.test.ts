import { describe, expect, it } from "vitest";
import {
  buildHeaders,
  sanitizeCustomHeaders,
  sanitizeHeader,
} from "~/server/utils/email-headers";

describe("email header sanitization", () => {
  it("removes reserved and invalid headers", () => {
    expect(sanitizeHeader("x-usesend-email-id", "123")).toBeUndefined();
    expect(sanitizeHeader("X-Entity-Ref-ID", "spoofed")).toBeUndefined();
    expect(
      sanitizeHeader("List-Unsubscribe", "<https://attacker.test>"),
    ).toBeUndefined();
    expect(sanitizeHeader("Precedence", "normal")).toBeUndefined();
    expect(
      sanitizeHeader("In-Reply-To", "<attacker@example.test>"),
    ).toBeUndefined();
    expect(
      sanitizeHeader("References", "<attacker@example.test>"),
    ).toBeUndefined();
    expect(sanitizeHeader("Content-Type", "text/html")).toBeUndefined();
    expect(sanitizeHeader("DKIM-Signature", "v=1; stale")).toBeUndefined();
    expect(sanitizeHeader("ARC-Seal", "i=1; stale")).toBeUndefined();
    expect(sanitizeHeader("X-SES-CONFIGURATION-SET", "other")).toBeUndefined();
    expect(sanitizeHeader("X-Test", "ok\r\nInjected: true")).toBeUndefined();
    expect(sanitizeHeader(123, "ok")).toBeUndefined();
  });

  it("returns undefined for empty sanitized map", () => {
    const result = sanitizeCustomHeaders({
      "x-usesend-email-id": "blocked",
      "x-bad": "hello\nworld",
    });

    expect(result).toBeUndefined();
  });

  it("adds defaults and keeps valid custom headers", () => {
    const headers = buildHeaders({
      emailId: "em_1",
      headers: {
        "X-Custom-Trace": "trace-1",
      },
      unsubUrl: "https://example.com/unsub",
      isBulk: true,
    });

    expect(headers["X-Usesend-Email-ID"]).toBe("em_1");
    expect(headers["X-Custom-Trace"]).toBe("trace-1");
    expect(headers["List-Unsubscribe"]).toBe("<https://example.com/unsub>");
    expect(headers["Precedence"]).toBe("bulk");
    expect(headers["X-Entity-Ref-ID"]).toBeTypeOf("string");
  });

  it("does not allow client headers to override server-owned delivery headers", () => {
    const headers = buildHeaders({
      emailId: "em_1",
      headers: {
        "X-Entity-Ref-ID": "spoofed-entity",
        "X-Usesend-Email-ID": "spoofed-email",
        "List-Unsubscribe": "<https://attacker.test/unsub>",
        "List-Unsubscribe-Post": "spoofed",
        Precedence: "normal",
        "In-Reply-To": "<attacker@example.test>",
        References: "<attacker@example.test>",
      },
      unsubUrl: "https://example.com/unsub",
      isBulk: true,
      inReplyToMessageId: "<incoming@example.test>",
    });

    expect(headers["X-Usesend-Email-ID"]).toBe("em_1");
    expect(headers["X-Entity-Ref-ID"]).not.toBe("spoofed-entity");
    expect(headers["List-Unsubscribe"]).toBe("<https://example.com/unsub>");
    expect(headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(headers.Precedence).toBe("bulk");
    expect(headers["In-Reply-To"]).toBe("<incoming@example.test>");
    expect(headers.References).toBe("<incoming@example.test>");
  });

  it("preserves an RFC message id for reply threading", () => {
    const headers = buildHeaders({
      inReplyToMessageId: "<incoming-42@example.test>",
    });

    expect(headers["In-Reply-To"]).toBe("<incoming-42@example.test>");
    expect(headers.References).toBe("<incoming-42@example.test>");
  });

  it("does not turn an injected reply id into a header", () => {
    const headers = buildHeaders({
      inReplyToMessageId: "<safe@example.test>\r\nBcc: attacker@example.test",
    });

    expect(headers["In-Reply-To"]).toBeUndefined();
    expect(headers.References).toBeUndefined();
  });

  it("drops unsafe unsubscribe URLs and only enables one-click for HTTPS", () => {
    expect(
      buildHeaders({ unsubUrl: "https://example.com/unsubscribe?id=abc" })[
        "List-Unsubscribe-Post"
      ],
    ).toBe("List-Unsubscribe=One-Click");

    const mailto = buildHeaders({ unsubUrl: "mailto:unsubscribe@example.com" });
    expect(mailto["List-Unsubscribe"]).toBe("<mailto:unsubscribe@example.com>");
    expect(mailto["List-Unsubscribe-Post"]).toBeUndefined();

    for (const unsafe of [
      "https://example.com/unsub\r\nBcc: attacker@example.com",
      "https://example.com/<unsub>",
      "javascript:alert(1)",
      "https://example.com/unsub path",
    ]) {
      const headers = buildHeaders({ unsubUrl: unsafe });
      expect(headers["List-Unsubscribe"]).toBeUndefined();
      expect(headers["List-Unsubscribe-Post"]).toBeUndefined();
    }
  });
});
