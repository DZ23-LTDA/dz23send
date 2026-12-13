import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetDocumentBytes, mockAppend } = vi.hoisted(() => ({
  mockGetDocumentBytes: vi.fn(),
  mockAppend: vi.fn(),
}));

vi.mock("~/server/service/storage-service", () => ({
  getDocumentBytes: mockGetDocumentBytes,
}));

vi.mock("./stalwart-message-sending", () => ({
  appendStalwartSentMessage: mockAppend,
}));

import { reconcilePendingMailboxSends } from "./mailbox-send-reconciler";

const now = new Date("2026-12-13T03:00:00.000Z");

function pending(overrides: Record<string, unknown> = {}) {
  return {
    id: "mailbox-message-1",
    mailboxId: "mailbox-1",
    messageId: "pending-1",
    sendKey: "reply:original:body",
    outboundEmailId: "email-1",
    sendReconcileClaimedAt: null,
    sendReconcileAttempts: 0,
    sendReconcileLastError: null,
    threadId: "thread-1",
    folder: "DRAFTS",
    from: "alice@example.test",
    to: ["bob@example.test"],
    cc: [],
    bcc: [],
    subject: "Re: subject",
    text: "body",
    html: null,
    mailbox: {
      address: "alice@example.test",
      storeAccountId: "account-1",
      storeCredentialCiphertext: "ciphertext",
    },
    attachments: [],
    ...overrides,
  };
}

function dbFor(candidate: ReturnType<typeof pending>, status = "SENT") {
  return {
    mailboxMessage: {
      findMany: vi.fn().mockResolvedValue([candidate]),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      update: vi.fn().mockResolvedValue(candidate),
    },
    email: {
      findUnique: vi.fn().mockResolvedValue({ latestStatus: status }),
    },
  } as any;
}

describe("reconcilePendingMailboxSends", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetDocumentBytes.mockResolvedValue(Buffer.from("attachment"));
    mockAppend.mockResolvedValue({ emailId: "store-email-1" });
  });

  it("does not publish a SENT copy before SMTP reports SENT", async () => {
    const db = dbFor(pending(), "QUEUED");

    await expect(reconcilePendingMailboxSends(db, { now })).resolves.toEqual({
      inspected: 1,
      reconciled: 0,
      skipped: 1,
      failed: 0,
    });
    expect(mockAppend).not.toHaveBeenCalled();
    expect(db.mailboxMessage.updateMany).not.toHaveBeenCalled();
  });

  it("claims and projects a sent pending message with attachments", async () => {
    const candidate = pending({
      attachments: [
        {
          id: "attachment-1",
          filename: "note.txt",
          mimeType: "text/plain",
          sizeBytes: 10,
          storageKey: "mailbox-attachments/a/note.txt",
        },
      ],
    });
    const db = dbFor(candidate);

    await expect(reconcilePendingMailboxSends(db, { now })).resolves.toEqual({
      inspected: 1,
      reconciled: 1,
      skipped: 0,
      failed: 0,
    });
    expect(mockAppend).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: "reply:original:body",
        attachments: [
          expect.objectContaining({ filename: "note.txt", bytes: expect.any(Buffer) }),
        ],
      }),
    );
    expect(db.mailboxMessage.update).toHaveBeenCalledWith({
      where: { id: "mailbox-message-1" },
      data: expect.objectContaining({
        messageId: "sent-email-1",
        folder: "SENT",
        storeEmailId: "store-email-1",
        sendReconcileClaimedAt: null,
      }),
    });
  });

  it("releases the lease and records a bounded error on failure", async () => {
    const db = dbFor(pending());
    mockAppend.mockRejectedValue(new Error("JMAP unavailable"));

    await expect(reconcilePendingMailboxSends(db, { now })).resolves.toEqual({
      inspected: 1,
      reconciled: 0,
      skipped: 0,
      failed: 1,
    });
    expect(db.mailboxMessage.update).toHaveBeenCalledWith({
      where: { id: "mailbox-message-1" },
      data: {
        sendReconcileClaimedAt: null,
        sendReconcileLastError: "JMAP unavailable",
      },
    });
  });
});
