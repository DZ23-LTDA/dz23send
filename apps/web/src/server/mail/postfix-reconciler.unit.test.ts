import { describe, expect, it, vi } from "vitest";
import {
  parsePostfixLogLine,
  reconcilePostfixLogs,
} from "./postfix-reconciler";

describe("Postfix queue-ID reconciliation", () => {
  it("parses cleanup Message-ID and recipient status events", () => {
    expect(
      parsePostfixLogLine(
        "Dec 12 20:00:00 dz23-mta postfix/cleanup[12]: A8BF92E4CF0: message-id=<abc@example.test>",
      ),
    ).toEqual({
      kind: "MESSAGE_ID",
      queueId: "A8BF92E4CF0",
      transportMessageId: "<abc@example.test>",
    });
    expect(
      parsePostfixLogLine(
        "Dec 12 20:00:01 dz23-mta postfix/smtp[13]: A8BF92E4CF0: to=<ok@example.net>, relay=mx.example.net, status=sent (250 2.0.0 queued)",
      ),
    ).toEqual({
      kind: "DELIVERY",
      queueId: "A8BF92E4CF0",
      address: "ok@example.net",
      status: "ACCEPTED",
    });
  });

  it("updates queue-ID and per-recipient states, including deferred delivery", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const db = { deliveryRecipient: { updateMany } } as any;
    const result = await reconcilePostfixLogs(
      db,
      [
        "postfix/cleanup[12]: A8BF92E4CF0: message-id=<abc@example.test>",
        "postfix/smtp[13]: A8BF92E4CF0: to=<ok@example.net>, status=sent (250)",
        "postfix/smtp[14]: A8BF92E4CF0: to=<later@example.net>, status=deferred (connect timeout)",
      ],
      { attempt: 2 },
    );

    expect(result).toEqual({ messageRows: 1, deliveryRows: 2 });
    expect(updateMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: expect.objectContaining({
          attempt: 2,
          transportMessageId: {
            in: ["<abc@example.test>", "abc@example.test"],
          },
        }),
        data: { queueId: "A8BF92E4CF0" },
      }),
    );
    expect(updateMany).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        data: {
          queueId: "A8BF92E4CF0",
          status: "DEFERRED",
          errorCode: "POSTFIX_DEFERRED",
        },
      }),
    );
  });
});
