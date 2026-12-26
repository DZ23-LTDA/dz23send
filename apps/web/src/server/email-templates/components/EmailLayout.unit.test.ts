import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EmailLayout } from "./EmailLayout";

describe("EmailLayout", () => {
  it("does not reference third-party web fonts", () => {
    const html = renderToStaticMarkup(
      createElement(
        EmailLayout,
        { preview: "Preview text" },
        createElement("p", null, "Message"),
      ),
    );

    expect(html).not.toContain("rsms.me");
    expect(html).not.toContain("font-files");
    expect(html).toContain("font-family: Inter");
  });
});
