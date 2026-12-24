import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { consumePostfixLogFile } from "./postfix-log-file-consumer";

function makeDb() {
  return {
    mailLogCursor: {
      findUnique: vi.fn().mockResolvedValue({ offset: 0n }),
      upsert: vi.fn().mockResolvedValue({ offset: 0n }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    deliveryRecipient: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      // The complete-record fixture represents the durable terminal state
      // required for the collector to resolve the SMTP-ambiguous attempt.
      // Without these fields the new fail-closed cursor policy correctly
      // keeps the chunk replayable as ambiguous.
      findMany: vi.fn().mockResolvedValue([
        {
          emailId: "email-1",
          attempt: 1,
          status: "ACCEPTED",
          transportMessageId: "<abc@example.test>",
        },
      ]),
    },
    mailOutbox: { updateMany: vi.fn() },
    email: {
      updateMany: vi.fn(),
      findUnique: vi.fn().mockResolvedValue({ teamId: 7 }),
    },
    $transaction: vi.fn(),
  } as any;
}

describe("Postfix log file consumer", () => {
  it("does not advance past a partial trailing record", async () => {
    const directory = await mkdtemp(join(tmpdir(), "dz23-postfix-"));
    const path = join(directory, "mail.log");
    const db = makeDb();
    try {
      await writeFile(
        path,
        "postfix/cleanup[12]: A8BF92E4CF0: message-id=<abc@example.test>",
      );
      await expect(
        consumePostfixLogFile(db, {
          source: "fixture",
          path,
          attempt: 1,
        }),
      ).resolves.toMatchObject({
        advanced: false,
        reason: "partial-record",
        expectedOffset: 0n,
      });
      expect(db.mailLogCursor.updateMany).not.toHaveBeenCalled();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("advances only complete records and delegates reconciliation", async () => {
    const directory = await mkdtemp(join(tmpdir(), "dz23-postfix-"));
    const path = join(directory, "mail.log");
    const db = makeDb();
    try {
      const log =
        "postfix/cleanup[12]: A8BF92E4CF0: message-id=<abc@example.test>\n" +
        "postfix/smtp[13]: A8BF92E4CF0: to=<ok@example.net>, status=sent (250)\n";
      await writeFile(path, log);
      await expect(
        consumePostfixLogFile(db, {
          source: "fixture",
          path,
          attempt: 1,
        }),
      ).resolves.toMatchObject({
        advanced: true,
        messageRows: 1,
        deliveryRows: 1,
      });
      expect(db.mailLogCursor.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { offset: BigInt(Buffer.byteLength(log)) },
        }),
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
