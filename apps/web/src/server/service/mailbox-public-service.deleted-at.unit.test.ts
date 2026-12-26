import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  mailboxFindFirst: vi.fn(),
  messageFindFirst: vi.fn(),
  messageFindMany: vi.fn(),
  messageCount: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("~/server/db", () => ({
  db: {
    mailbox: { findFirst: mocks.mailboxFindFirst },
    mailboxMessage: {
      findFirst: mocks.messageFindFirst,
      findMany: mocks.messageFindMany,
      count: mocks.messageCount,
    },
    $transaction: mocks.transaction,
  },
}));

vi.mock("~/server/service/audit-log", () => ({
  appendAuditLog: vi.fn(),
}));
vi.mock("~/server/service/storage-service", () => ({
  getDocumentBytes: vi.fn(),
  getDocumentUploadUrl: vi.fn(),
  MAILBOX_ATTACHMENT_UPLOAD_URL_TTL_SECONDS: 60,
}));
vi.mock("~/server/service/email-service", () => ({
  sendEmail: vi.fn(),
}));
vi.mock("~/server/mail/stalwart-message-sending", () => ({
  appendStalwartSentMessage: vi.fn(),
}));
vi.mock("~/server/mail/stalwart-sieve", () => ({
  listMailboxSieveScripts: vi.fn(),
  saveMailboxSieveFilter: vi.fn(),
}));
vi.mock("~/server/mail/mailbox-search", () => ({
  mailboxSearchText: vi.fn(),
  normalizeMailboxSearchText: (value: string) => value,
}));
vi.mock("~/server/api/routers/mailbox-recipients", () => ({
  forwardedText: vi.fn(),
  uniqueMailboxRecipients: vi.fn(),
}));
vi.mock("~/server/mail/mailbox-attachments", () => ({
  MAX_MAILBOX_ATTACHMENT_BYTES: 10_000_000,
  isSafeAttachmentMimeType: vi.fn(),
  isSafeAttachmentStorageKey: vi.fn(),
  safeAttachmentName: vi.fn(),
  validateAttachmentPayload: vi.fn(),
}));
vi.mock("~/server/service/mailbox-quota-service", () => ({
  releaseMailboxQuota: vi.fn(),
  reserveMailboxQuota: vi.fn(),
}));

import {
  getPublicMailboxMessage,
  listPublicMailboxMessages,
  replyPublicMailboxMessage,
} from "./mailbox-public-service";

describe("public mailbox logical deletion boundary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.mailboxFindFirst.mockResolvedValue({ id: "mailbox-1" });
    mocks.messageFindFirst.mockResolvedValue(null);
    mocks.messageFindMany.mockResolvedValue([]);
    mocks.messageCount.mockResolvedValue(0);
    mocks.transaction.mockImplementation((queries: Promise<unknown>[]) =>
      Promise.all(queries),
    );
  });

  it("excludes deleted messages from public listing and count", async () => {
    await listPublicMailboxMessages(42, {
      mailboxId: "mailbox-1",
      page: 1,
      limit: 20,
    });

    expect(mocks.messageFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ deletedAt: null }),
      }),
    );
    expect(mocks.messageCount).toHaveBeenCalledWith({
      where: expect.objectContaining({ deletedAt: null }),
    });
  });

  it("rejects deleted messages from public detail", async () => {
    await expect(
      getPublicMailboxMessage(42, "mailbox-1", "message-1"),
    ).rejects.toThrow("MAILBOX_MESSAGE_NOT_FOUND");

    expect(mocks.messageFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "message-1",
          mailboxId: "mailbox-1",
          deletedAt: null,
        }),
      }),
    );
  });

  it("rejects deleted messages before public reply/forward actions", async () => {
    await expect(
      replyPublicMailboxMessage(42, {
        mailboxId: "mailbox-1",
        messageId: "message-1",
        text: "reply should be blocked",
      }),
    ).rejects.toThrow("MAILBOX_MESSAGE_NOT_FOUND");

    expect(mocks.messageFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "message-1",
          mailboxId: "mailbox-1",
          deletedAt: null,
        }),
      }),
    );
  });
});
