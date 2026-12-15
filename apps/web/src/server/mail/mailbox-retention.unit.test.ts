import { MailboxFolder } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import {
  mailboxMessageToEml,
  mailboxMessagesToMbox,
  mailboxRetentionCutoff,
  listPurgeableMailboxMessageIds,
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

  it("computes the fixed trash/spam retention cutoff", () => {
    expect(mailboxRetentionCutoff(new Date("2026-02-01T00:00:00.000Z")).toISOString()).toBe("2026-01-02T00:00:00.000Z");
  });

  it("queries only expired trash/spam messages without legal hold", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    await listPurgeableMailboxMessageIds({ mailboxMessage: { findMany } } as never, new Date("2026-02-01T00:00:00.000Z"));
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        folder: { in: [MailboxFolder.TRASH, MailboxFolder.SPAM] },
        legalHold: false,
      }),
    }));
  });
});
