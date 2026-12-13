export const MAX_MAILBOX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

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
  return (
    segment !== "." &&
    segment !== ".." &&
    !segment.includes("\\")
  );
}
