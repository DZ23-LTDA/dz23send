import { describe, expect, it } from "vitest";
import {
  attachmentKeyPrefix,
  isSafeAttachmentMimeType,
  isSafeAttachmentStorageKey,
  safeAttachmentName,
} from "./mailbox-attachments";

describe("mailbox attachment contracts", () => {
  it("normalizes filenames without allowing path separators or empty names", () => {
    expect(safeAttachmentName("../invoice/2026.pdf")).toBe(".._invoice_2026.pdf");
    expect(safeAttachmentName("   ")).toBe("attachment");
  });

  it("accepts tokenized MIME types and rejects header-like values", () => {
    expect(isSafeAttachmentMimeType("application/pdf")).toBe(true);
    expect(isSafeAttachmentMimeType("text/plain; charset=utf-8")).toBe(false);
    expect(isSafeAttachmentMimeType("text/plain\r\nX-Injected: yes")).toBe(false);
    expect(isSafeAttachmentMimeType("textplain")).toBe(false);
  });

  it("requires an exact tenant/mailbox/message storage prefix", () => {
    const prefix = attachmentKeyPrefix("team-1", "mailbox-1", "message-1");
    expect(
      isSafeAttachmentStorageKey(
        `${prefix}id-note.txt`,
        "team-1",
        "mailbox-1",
        "message-1",
      ),
    ).toBe(true);
    expect(
      isSafeAttachmentStorageKey(
        `${prefix}id..note.txt`,
        "team-1",
        "mailbox-1",
        "message-1",
      ),
    ).toBe(true);
    expect(
      isSafeAttachmentStorageKey(
        `${prefix}../other.txt`,
        "team-1",
        "mailbox-1",
        "message-1",
      ),
    ).toBe(false);
    expect(
      isSafeAttachmentStorageKey(
        `${prefix}id\\other.txt`,
        "team-1",
        "mailbox-1",
        "message-1",
      ),
    ).toBe(false);
    expect(
      isSafeAttachmentStorageKey(
        `${prefix}id-note.txt`,
        "team-2",
        "mailbox-1",
        "message-1",
      ),
    ).toBe(false);
  });
});
