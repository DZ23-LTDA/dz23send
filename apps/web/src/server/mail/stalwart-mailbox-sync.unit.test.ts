import { describe, expect, it } from "vitest";
import {
  attachmentParts,
  MAX_MIME_PART_DEPTH,
  MAX_MIME_PARTS,
  type StorePart,
} from "./stalwart-mailbox-sync";

function nestedPart(depth: number): StorePart {
  return depth === 0 ? { type: "text/plain" } : { subParts: [nestedPart(depth - 1)] };
}

describe("Stalwart MIME structure limits", () => {
  it("collects ordinary attachment parts", () => {
    const result = attachmentParts({
      type: "multipart/mixed",
      subParts: [
        { type: "text/plain" },
        { type: "text/plain", name: "note.txt", blobId: "blob-1" },
      ],
    });
    expect(result).toHaveLength(1);
    expect(result[0]?.name).toBe("note.txt");
  });

  it("rejects excessive nesting and part counts", () => {
    expect(() => attachmentParts(nestedPart(MAX_MIME_PART_DEPTH + 1))).toThrow(
      /MIME structure exceeds mailbox limits/,
    );
    const tooMany = {
      type: "multipart/mixed",
      subParts: Array.from({ length: MAX_MIME_PARTS + 1 }, () => ({ type: "text/plain" })),
    } satisfies StorePart;
    expect(() => attachmentParts(tooMany)).toThrow(/MIME structure exceeds mailbox limits/);
  });
});
