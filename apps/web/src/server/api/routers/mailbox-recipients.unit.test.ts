import { describe, expect, it } from "vitest";
import { forwardedText, uniqueMailboxRecipients } from "./mailbox-recipients";

describe("mailbox recipients", () => {
  it("deduplicates case-insensitively and never replies to the own mailbox", () => {
    expect(
      uniqueMailboxRecipients(
        [
          "Me@Example.test",
          "friend@example.test",
          "FRIEND@example.test",
          "other@example.test",
        ],
        "me@example.test",
      ),
    ).toEqual(["friend@example.test", "other@example.test"]);
  });

  it("builds a deterministic forwarded text with the original message", () => {
    expect(
      forwardedText({
        note: "Veja abaixo",
        from: "sender@example.test",
        to: ["me@example.test"],
        cc: [],
        subject: "Original",
        date: new Date("2026-12-13T12:00:00.000Z"),
        text: "corpo",
      }),
    ).toContain("Assunto: Original");
    expect(
      forwardedText({
        from: "sender@example.test",
        to: [],
        cc: [],
        subject: "Original",
        date: new Date("2026-12-13T12:00:00.000Z"),
        text: "corpo",
      }),
    ).toContain("corpo");
  });
});
