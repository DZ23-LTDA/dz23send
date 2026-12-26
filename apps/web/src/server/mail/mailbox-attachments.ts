import { gunzipSync } from "node:zlib";

export const MAX_MAILBOX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
export const MAX_ARCHIVE_ENTRIES = 1_000;
export const MAX_ARCHIVE_COMPRESSION_RATIO = 100;

const MIME_TOKEN = "[A-Za-z0-9!#$%&'*+.^\\x60|~-]+";
const MIME_TYPE = new RegExp(`^${MIME_TOKEN}/${MIME_TOKEN}$`);

export function safeAttachmentName(value: string) {
  return (
    value
      .trim()
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 120) || "attachment"
  );
}

export function isSafeAttachmentMimeType(value: string) {
  return value.length <= 120 && MIME_TYPE.test(value);
}

function hasSignature(bytes: Buffer, signature: number[]) {
  return signature.every((value, index) => bytes[index] === value);
}

function validateZip(bytes: Buffer) {
  const minimumEndRecord = 22;
  const searchStart = Math.max(0, bytes.length - (minimumEndRecord + 0xffff));
  let endOffset = -1;
  for (
    let offset = bytes.length - minimumEndRecord;
    offset >= searchStart;
    offset -= 1
  ) {
    if (bytes.readUInt32LE(offset) === 0x06054b50) {
      endOffset = offset;
      break;
    }
  }
  if (endOffset < 0) throw new Error("Invalid ZIP archive");

  const entries = bytes.readUInt16LE(endOffset + 10);
  const centralDirectorySize = bytes.readUInt32LE(endOffset + 12);
  const centralDirectoryOffset = bytes.readUInt32LE(endOffset + 16);
  if (
    entries === 0xffff ||
    centralDirectorySize === 0xffffffff ||
    centralDirectoryOffset === 0xffffffff ||
    entries > MAX_ARCHIVE_ENTRIES ||
    centralDirectoryOffset + centralDirectorySize > bytes.length
  ) {
    throw new Error("ZIP archive exceeds supported limits");
  }

  let offset = centralDirectoryOffset;
  let totalCompressed = 0;
  let totalExpanded = 0;
  for (let index = 0; index < entries; index += 1) {
    if (
      offset + 46 > bytes.length ||
      bytes.readUInt32LE(offset) !== 0x02014b50
    ) {
      throw new Error("Invalid ZIP central directory");
    }
    const compressedSize = bytes.readUInt32LE(offset + 20);
    const expandedSize = bytes.readUInt32LE(offset + 24);
    const externalAttributes = bytes.readUInt32LE(offset + 38);
    const filenameLength = bytes.readUInt16LE(offset + 28);
    const extraLength = bytes.readUInt16LE(offset + 30);
    const commentLength = bytes.readUInt16LE(offset + 32);
    const recordLength = 46 + filenameLength + extraLength + commentLength;
    if (offset + recordLength > bytes.length)
      throw new Error("Invalid ZIP record");

    const filename = bytes
      .subarray(offset + 46, offset + 46 + filenameLength)
      .toString("utf8");
    // Unix ZIP entries encode the file type in the high mode bits. Symlinks
    // must not be accepted into an attachment archive because extraction by a
    // downstream worker could escape the intended destination directory.
    const unixFileType = (externalAttributes >>> 16) & 0xf000;
    if (unixFileType === 0xa000) {
      throw new Error("ZIP archive contains an unsafe symbolic link");
    }
    if (
      filename.startsWith("/") ||
      filename.includes("\\") ||
      filename.includes("\u0000") ||
      /^[a-z]:\//i.test(filename) ||
      filename.split("/").some((segment) => segment === "..")
    ) {
      throw new Error("ZIP archive contains an unsafe path");
    }
    totalCompressed += compressedSize;
    totalExpanded += expandedSize;
    if (
      totalExpanded > MAX_MAILBOX_ATTACHMENT_BYTES ||
      totalExpanded >
        Math.max(1, totalCompressed) * MAX_ARCHIVE_COMPRESSION_RATIO
    ) {
      throw new Error("ZIP archive exceeds expansion limits");
    }
    offset += recordLength;
  }
  if (offset > centralDirectoryOffset + centralDirectorySize) {
    throw new Error("Invalid ZIP central directory size");
  }
}

export function validateAttachmentPayload(
  bytes: Buffer,
  filename: string,
  mimeType: string,
) {
  if (bytes.length > MAX_MAILBOX_ATTACHMENT_BYTES) {
    throw new Error("Attachment exceeds mailbox limit");
  }
  const lowerName = filename.toLowerCase();
  const lowerType = mimeType.toLowerCase();
  const isZip =
    hasSignature(bytes, [0x50, 0x4b, 0x03, 0x04]) ||
    lowerName.endsWith(".zip") ||
    lowerType === "application/zip";
  if (isZip) validateZip(bytes);

  const isGzip =
    hasSignature(bytes, [0x1f, 0x8b]) ||
    lowerName.endsWith(".gz") ||
    lowerType === "application/gzip";
  if (isGzip) {
    try {
      const expanded = gunzipSync(bytes, {
        maxOutputLength: MAX_MAILBOX_ATTACHMENT_BYTES + 1,
      });
      if (expanded.length > MAX_MAILBOX_ATTACHMENT_BYTES) {
        throw new Error("Gzip attachment exceeds expansion limits");
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes("expansion limits"))
        throw error;
      throw new Error("Invalid or unsafe gzip attachment");
    }
  }
}

export function attachmentKeyPrefix(
  teamId: string | number,
  mailboxId: string,
  messageId: string,
) {
  return `mailbox-attachments/${teamId}/${mailboxId}/${messageId}/`;
}

export function isSafeAttachmentStorageKey(
  key: string,
  teamId: string | number,
  mailboxId: string,
  messageId: string,
) {
  const prefix = attachmentKeyPrefix(teamId, mailboxId, messageId);
  const relative = key.startsWith(prefix) ? key.slice(prefix.length) : "";
  const segments = relative.split("/");
  if (segments.length !== 1) return false;
  const [segment] = segments;
  if (!segment) return false;
  return segment !== "." && segment !== ".." && !segment.includes("\\");
}
