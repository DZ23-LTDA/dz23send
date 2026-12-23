import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  appendAuditLog: vi.fn(),
  getDocumentUploadUrl: vi.fn(),
}));

vi.mock("~/server/db", () => ({
  db: { mailboxMessage: { findFirst: mocks.findFirst } },
}));
vi.mock("~/server/service/audit-log", () => ({
  appendAuditLog: mocks.appendAuditLog,
}));
vi.mock("~/server/service/storage-service", () => ({
  getDocumentUploadUrl: mocks.getDocumentUploadUrl,
  getDocumentBytes: vi.fn(),
  MAILBOX_ATTACHMENT_UPLOAD_URL_TTL_SECONDS: 60,
}));

import { createPublicMailboxAttachmentUpload } from "./mailbox-public-service";

describe("public mailbox attachment upload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findFirst.mockResolvedValue({
      id: "message-1",
      from: "user@example.test",
      outboundEmailId: null,
    });
    mocks.getDocumentUploadUrl.mockResolvedValue(
      "https://storage.example.test/signed-upload",
    );
  });

  it("audits the capability without recording its signed URL", async () => {
    const result = await createPublicMailboxAttachmentUpload(
      42,
      {
        mailboxId: "mailbox-1",
        messageId: "message-1",
        filename: "evidence.txt",
        mimeType: "text/plain",
        sizeBytes: 12,
      },
      {
        operation: "create_mailbox_attachment_upload",
        correlationId: "corr-1",
        actorId: "actor-1",
      },
    );

    expect(result.uploadUrl).toBe("https://storage.example.test/signed-upload");
    expect(result.expiresIn).toBe(60);
    expect(mocks.getDocumentUploadUrl).toHaveBeenCalledWith(
      expect.stringContaining("mailbox-attachments/42/mailbox-1/message-1/"),
      "text/plain",
      undefined,
      { expiresIn: 60 },
    );
    expect(mocks.appendAuditLog).toHaveBeenCalledOnce();
    const audit = mocks.appendAuditLog.mock.calls[0]?.[1];
    expect(audit).toEqual(
      expect.objectContaining({
        teamId: 42,
        action: "MAILBOX_ATTACHMENT_UPLOAD_URL_CREATED",
        resourceType: "MailboxMessage",
        resourceId: "message-1",
        details: expect.objectContaining({
          operation: "create_mailbox_attachment_upload",
          correlationId: "corr-1",
          actorId: "actor-1",
          mailboxId: "mailbox-1",
          messageId: "message-1",
          filename: "evidence.txt",
          mimeType: "text/plain",
          sizeBytes: 12,
          expiresIn: 60,
        }),
      }),
    );
    expect(JSON.stringify(audit)).not.toContain("signed-upload");
  });
});
