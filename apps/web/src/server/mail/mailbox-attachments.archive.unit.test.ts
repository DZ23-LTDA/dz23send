import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  MAX_MAILBOX_ATTACHMENT_BYTES,
  validateAttachmentPayload,
} from "./mailbox-attachments";

function fakeZip(
  expandedSize: number,
  filename = "payload.txt",
  externalAttributes = 0,
) {
  const name = Buffer.from(filename);
  const local = Buffer.alloc(30 + name.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(name.length, 26);
  name.copy(local, 30);
  const central = Buffer.alloc(46 + name.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(1, 20);
  central.writeUInt32LE(expandedSize, 24);
  central.writeUInt32LE(externalAttributes, 38);
  name.copy(central, 46);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length, 16);
  return Buffer.concat([local, central, end]);
}

describe("mailbox archive limits", () => {
  it("accepts a small gzip and rejects expansion beyond the mailbox cap", () => {
    expect(() =>
      validateAttachmentPayload(
        gzipSync(Buffer.from("ok")),
        "note.gz",
        "application/gzip",
      ),
    ).not.toThrow();
    expect(() =>
      validateAttachmentPayload(
        gzipSync(Buffer.alloc(MAX_MAILBOX_ATTACHMENT_BYTES + 1)),
        "bomb.gz",
        "application/gzip",
      ),
    ).toThrow(/expansion|limit/i);
  });

  it("rejects ZIP expansion bombs and unsafe archive paths", () => {
    expect(() =>
      validateAttachmentPayload(
        fakeZip(MAX_MAILBOX_ATTACHMENT_BYTES + 1),
        "bomb.zip",
        "application/zip",
      ),
    ).toThrow(/expansion|limit/i);
    expect(() =>
      validateAttachmentPayload(
        fakeZip(1, "../escape.txt"),
        "path.zip",
        "application/zip",
      ),
    ).toThrow(/unsafe path/i);
    expect(() =>
      validateAttachmentPayload(
        fakeZip(1, "C:/escape.txt"),
        "drive-path.zip",
        "application/zip",
      ),
    ).toThrow(/unsafe path/i);
    expect(() =>
      validateAttachmentPayload(
        fakeZip(1, "safe\u0000name.txt"),
        "nul-path.zip",
        "application/zip",
      ),
    ).toThrow(/unsafe path/i);
  });

  it("rejects symbolic-link entries before an archive can be extracted", () => {
    const unixSymlinkAttributes = 0xa0000000;
    expect(() =>
      validateAttachmentPayload(
        fakeZip(1, "link.txt", unixSymlinkAttributes),
        "link.zip",
        "application/zip",
      ),
    ).toThrow(/symbolic link/i);
  });

  it("rejects a file named as an archive when the payload is malformed", () => {
    expect(() =>
      validateAttachmentPayload(
        Buffer.from("not a zip"),
        "broken.zip",
        "application/zip",
      ),
    ).toThrow(/invalid zip/i);
  });
});
