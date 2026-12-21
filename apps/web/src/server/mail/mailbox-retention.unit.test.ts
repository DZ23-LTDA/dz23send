import { MailboxFolder } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import {
  mailboxMessageToEml,
  mailboxMessagesToMbox,
  mailboxRetentionCutoff,
  listPurgeableMailboxMessageIds,
  purgeMailboxRetention,
} from "./mailbox-retention";

const first = {
  messageId: "m-1",
  from: "sender@example.test",
  to: ["receiver@example.test"],
  cc: [],
  bcc: ["hidden@example.test"],
  subject: "safe\r\nsubject",
  text: "body\nFrom should be escaped",
  html: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
};

describe("mailbox retention and export", () => {
  it("exports sanitized EML without allowing header injection", () => {
    const eml = mailboxMessageToEml(first);
    expect(eml).toContain("Subject: safe subject\r\n");
    expect(eml).toContain("Bcc: hidden@example.test\r\n");
    expect(eml).toContain("Content-Type: text/plain");
    expect(eml).not.toContain("safe\r\nsubject:");
  });

  it("exports deterministic MBOX and escapes body From lines", () => {
    const mbox = mailboxMessagesToMbox([first]);
    expect(mbox).toContain("From sender@example.test Thu, 01 Jan 2026");
    expect(mbox).toContain(">From should be escaped");
  });

  it("exports attachment bytes as a bounded MIME part", () => {
    const eml = mailboxMessageToEml({
      ...first,
      attachments: [
        {
          filename: "report.txt\r\nX-Injected: yes",
          mimeType: "text/plain",
          bytes: Buffer.from("attachment body"),
        },
      ],
    });
    expect(eml).toContain("Content-Type: multipart/mixed;");
    expect(eml).toContain(
      'Content-Disposition: attachment; filename="report.txt X-Injected: yes"',
    );
    expect(eml).toContain(Buffer.from("attachment body").toString("base64"));
    expect(eml).not.toContain("X-Injected: yes\r\n");
  });

  it("computes the fixed trash/spam retention cutoff", () => {
    expect(
      mailboxRetentionCutoff(
        new Date("2026-02-01T00:00:00.000Z"),
      ).toISOString(),
    ).toBe("2026-01-02T00:00:00.000Z");
  });

  it("queries only expired trash/spam messages without legal hold", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    await listPurgeableMailboxMessageIds(
      { mailboxMessage: { findMany } } as never,
      new Date("2026-02-01T00:00:00.000Z"),
    );
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          folder: { in: [MailboxFolder.TRASH, MailboxFolder.SPAM] },
          legalHold: false,
        }),
      }),
    );
  });

  it("removes private attachment objects before deleting expired messages", async () => {
    const deleteObject = vi.fn().mockResolvedValue(undefined);
    const deleteMany = vi.fn().mockResolvedValue({ count: 1 });
    const findMany = vi.fn().mockResolvedValue([
      {
        id: "message-expired",
        mailboxId: "mailbox-1",
        sizeBytes: 100,
        attachments: [
          {
            storageKey: "mailbox-attachments/team/message/file.txt",
            sizeBytes: 25,
          },
        ],
      },
    ]);
    const transaction = vi.fn(async (callback) =>
      callback({
        mailbox: {
          findUniqueOrThrow: vi.fn().mockResolvedValue({ teamId: 7 }),
        },
        mailboxMessage: { deleteMany },
        $executeRaw: vi.fn().mockResolvedValue(1),
      }),
    );

    const result = await purgeMailboxRetention(
      { mailboxMessage: { findMany }, $transaction: transaction } as never,
      { deleteObject },
      new Date("2026-02-01T00:00:00.000Z"),
      10,
    );

    expect(deleteObject).toHaveBeenCalledWith(
      "mailbox-attachments/team/message/file.txt",
    );
    expect(deleteMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "message-expired",
          legalHold: false,
        }),
      }),
    );
    expect(result).toMatchObject({ selected: 1, purged: 1 });
  });

  it("does not purge messages protected by legal hold", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const deleteMany = vi.fn();

    const result = await purgeMailboxRetention(
      { mailboxMessage: { findMany, deleteMany } } as never,
      { deleteObject: vi.fn() },
      new Date("2026-02-01T00:00:00.000Z"),
    );

    expect(result).toMatchObject({ selected: 0, purged: 0 });
    expect(deleteMany).not.toHaveBeenCalled();
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ legalHold: false }),
      }),
    );
  });
});
