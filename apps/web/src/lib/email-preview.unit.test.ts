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
