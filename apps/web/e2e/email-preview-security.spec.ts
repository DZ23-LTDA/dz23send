import { expect, test } from "@playwright/test";

import { getEmailPreviewSrcDoc } from "../src/lib/email-preview";

test.describe("email preview defensive XSS corpus", () => {
  test("does not execute active content or make external requests", async ({
    page,
  }) => {
    const srcDoc = getEmailPreviewSrcDoc(
      `<html><body>
        <script>document.body.dataset.xss = "executed"</script>
        <img src="https://attacker.test/pixel.gif" onerror="alert(1)">
        <form action="https://attacker.test/submit"><button>Send</button></form>
        <svg onload="alert(2)"><circle /></svg>
        <p id="safe">Synthetic untrusted message</p>
      </body></html>`,
      null,
    );
    expect(srcDoc).not.toBeNull();
    if (srcDoc === null) throw new Error("Expected a preview document");

    const externalRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("attacker.test")) {
        externalRequests.push(request.url());
      }
    });

    await page.setContent('<iframe id="preview" title="Email preview"></iframe>');
    const iframe = page.locator("#preview");
    await iframe.evaluate(
      (node, documentHtml) => {
        node.setAttribute("sandbox", "allow-same-origin");
        (node as HTMLIFrameElement).srcdoc = documentHtml;
      },
      srcDoc,
    );

    await expect(page.frameLocator("#preview").locator("#safe")).toHaveText(
      "Synthetic untrusted message",
    );
    expect(await iframe.getAttribute("sandbox")).toBe("allow-same-origin");
    expect(srcDoc).toContain("script-src 'none'");
    expect(srcDoc).not.toContain("<script");
    expect(srcDoc).not.toContain("<form");
    expect(srcDoc).not.toContain("<svg");
    expect(externalRequests).toEqual([]);
  });
});
