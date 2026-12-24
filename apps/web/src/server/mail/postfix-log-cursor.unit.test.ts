import { describe, expect, it, vi } from "vitest";
import { consumePostfixLogChunk } from "./postfix-log-cursor";

function makeDb(offset = 0n) {
  return {
    mailLogCursor: {
      upsert: vi.fn().mockResolvedValue({ offset }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    deliveryRecipient: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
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

describe("Postfix log cursor", () => {
  it("advances only after reconciling an ordered chunk", async () => {
    const db = makeDb();
    const result = await consumePostfixLogChunk(db, {
      source: "postfix-fixture",
      startOffset: 0n,
      nextOffset: 128n,
      attempt: 1,
      lines: [
        "postfix/cleanup[12]: A8BF92E4CF0: message-id=<abc@example.test>",
        "postfix/smtp[13]: A8BF92E4CF0: to=<ok@example.net>, status=sent (250)",
      ],
    });

    expect(result).toMatchObject({
      advanced: true,
      expectedOffset: 128n,
      messageRows: 1,
      deliveryRows: 1,
    });
    expect(db.mailLogCursor.updateMany).toHaveBeenCalledWith({
      where: { source: "postfix-fixture", offset: 0n },
      data: { offset: 128n },
    });
  });

  it("rejects a stale or gapped chunk without touching delivery rows", async () => {
    const db = makeDb(128n);
    const result = await consumePostfixLogChunk(db, {
      source: "postfix-fixture",
      startOffset: 0n,
      nextOffset: 256n,
      attempt: 1,
      lines: ["ignored"],
    });

    expect(result).toEqual({
      advanced: false,
      expectedOffset: 128n,
      messageRows: 0,
      deliveryRows: 0,
    });
    expect(db.deliveryRecipient.updateMany).not.toHaveBeenCalled();
    expect(db.mailLogCursor.updateMany).not.toHaveBeenCalled();
  });
});
