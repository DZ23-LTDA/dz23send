import { describe, expect, it } from "vitest";

import { getEmailPreviewSrcDoc } from "./email-preview";

describe("getEmailPreviewSrcDoc", () => {
  it("adds a restrictive CSP to html previews", () => {
    const html = "<html><body><h1>Hello</h1></body></html>";
    const srcDoc = getEmailPreviewSrcDoc(html, "ignored text");
    expect(srcDoc).toContain("Content-Security-Policy");
    expect(srcDoc).toContain("script-src 'none'");
    expect(srcDoc).toContain("<h1>Hello</h1>");
  });

  it("removes active tags, event handlers, and dangerous URLs", () => {
    const html = `<html><head><title>Hi</title></head><body onload="alert(1)"><script>alert(1)</script><img src="javascript:alert(1)" onerror="alert(2)"><form action="https://evil.test"><button>Send</button></form><p>Safe</p></body></html>`;
    const srcDoc = getEmailPreviewSrcDoc(html, null);
    expect(srcDoc).not.toContain("<script");
    expect(srcDoc).not.toContain("onload");
    expect(srcDoc).not.toContain("onerror");
    expect(srcDoc).not.toContain("javascript:");
    expect(srcDoc).not.toContain("<form");
    expect(srcDoc).toContain("Safe");
  });

  it("removes SVG/link/style payloads and entity-obfuscated URLs", () => {
    const html = `<svg onload="alert(1)"><script>alert(2)</script></svg><link rel="stylesheet" href="https://evil.test/x.css"><style>@import url(https://evil.test/x.css)</style><a href="java&#x73;cript:alert(3)">Safe link</a><img src="java&colon;alert(4)">`;
    const srcDoc = getEmailPreviewSrcDoc(html, null);
    expect(srcDoc).not.toContain("<svg");
    expect(srcDoc).not.toContain("<link");
    expect(srcDoc).not.toContain("<style");
    expect(srcDoc).not.toMatch(/javascript\s*:/i);
    expect(srcDoc).toContain("Safe link");
  });

  it("rejects named whitespace entities that obscure a dangerous URL scheme", () => {
    const html =
      '<a href="java&Tab;script:alert(1)">tab</a><img src="java&NewLine;script:alert(2)">';
    const srcDoc = getEmailPreviewSrcDoc(html, null);
    expect(srcDoc).not.toMatch(/javascript\s*:/i);
    expect(srcDoc).not.toContain("href=");
    expect(srcDoc).not.toContain("src=");
  });

  it("removes legacy executable CSS expressions", () => {
    const srcDoc = getEmailPreviewSrcDoc(
      '<p style="width: expression(alert(1)); color: red">Safe</p>',
      null,
    );
    expect(srcDoc).not.toContain("expression(");
    expect(srcDoc).toContain("Safe");
  });

  it("removes image sources before the browser can attempt remote loads", () => {
    const srcDoc = getEmailPreviewSrcDoc(
      '<img src="https://attacker.test/pixel.gif" srcset="https://attacker.test/2x.gif 2x"><source src="https://attacker.test/source.gif"><p>Safe</p>',
      null,
    );
    expect(srcDoc).not.toContain("attacker.test");
    expect(srcDoc).toContain("<p>Safe</p>");
  });

  it("does not throw on malformed numeric entities", () => {
    expect(() =>
      getEmailPreviewSrcDoc(
        '<a href="java&#999999999;script:alert(1)">Safe</a>',
        null,
      ),
    ).not.toThrow();
  });

  it("wraps a text-only body in a plain-text document", () => {
    const srcDoc = getEmailPreviewSrcDoc(null, "Hello\n\nworld");
    expect(srcDoc).toContain("<pre");
    expect(srcDoc).toContain("Hello\n\nworld");
  });

  it("escapes html inside a text body instead of rendering it", () => {
    const srcDoc = getEmailPreviewSrcDoc(null, 'Use <b> & "quotes" wisely');
    expect(srcDoc).not.toContain("<b>");
    expect(srcDoc).toContain("&lt;b&gt; &amp; &quot;quotes&quot; wisely");
  });

  it("treats an empty html string as absent and falls back to text", () => {
    const srcDoc = getEmailPreviewSrcDoc("", "plain body");
    expect(srcDoc).toContain("plain body");
    expect(srcDoc).toContain("<pre");
  });

  it("returns null when neither html nor text is present", () => {
    expect(getEmailPreviewSrcDoc(null, null)).toBeNull();
    expect(getEmailPreviewSrcDoc("", "")).toBeNull();
    expect(getEmailPreviewSrcDoc(undefined, undefined)).toBeNull();
  });
});
