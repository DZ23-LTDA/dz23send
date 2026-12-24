import { describe, expect, it, vi } from "vitest";
vi.mock("../service/owned-smtp-webhook", () => ({
  emitOwnedSmtpSentWebhook: vi.fn(),
}));
import {
  parsePostfixLogLine,
  reconcilePostfixAttempt,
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
    const findMany = vi
      .fn()
      .mockResolvedValue([{ emailId: "email-1", attempt: 2 }]);
    const db = { deliveryRecipient: { updateMany, findMany } } as any;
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
    expect(updateMany.mock.calls).toEqual(
      expect.arrayContaining([
        [
          expect.objectContaining({
            where: expect.objectContaining({ attempt: 2 }),
            data: {
              queueId: "A8BF92E4CF0",
              status: "ACCEPTED",
              errorCode: null,
            },
          }),
        ],
      ]),
    );
    expect(updateMany.mock.calls).toEqual(
      expect.arrayContaining([
        [
          expect.objectContaining({
            where: expect.objectContaining({
              attempt: 2,
              AND: expect.arrayContaining([
                expect.objectContaining({
                  OR: expect.arrayContaining([
                    { status: { in: ["SUBMITTING", "DEFERRED"] } },
                    { status: "ACCEPTED", queueId: null },
                  ]),
                }),
              ]),
            }),
            data: {
              queueId: "A8BF92E4CF0",
              status: "DEFERRED",
              errorCode: "POSTFIX_DEFERRED",
            },
          }),
        ],
      ]),
    );
    expect(updateMany.mock.calls).toEqual(
      expect.arrayContaining([
        [
          expect.objectContaining({
            where: expect.objectContaining({
              attempt: 2,
              OR: expect.arrayContaining([
                {
                  transportMessageId: {
                    in: expect.arrayContaining([
                      "<abc@example.test>",
                      "abc@example.test",
                    ]),
                  },
                },
              ]),
            }),
            data: {
              queueId: "A8BF92E4CF0",
              transportMessageId: "<abc@example.test>",
            },
          }),
        ],
      ]),
    );
    expect(updateMany.mock.calls.length).toBe(3);
  });

  it("does not let a stale deferred event downgrade a terminal delivery", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 0 });
    const findMany = vi
      .fn()
      .mockResolvedValue([{ emailId: "email-1", attempt: 1 }]);
    const db = { deliveryRecipient: { updateMany, findMany } } as any;

    await reconcilePostfixLogs(
      db,
      [
        "postfix/cleanup[12]: A8BF92E4CF0: message-id=<abc@example.test>",
        "postfix/smtp[13]: A8BF92E4CF0: to=<ok@example.net>, status=deferred (timeout)",
      ],
      { attempt: 1 },
    );

    const deferredCall = updateMany.mock.calls.find(
      ([input]) => input.data?.status === "DEFERRED",
    );
    expect(deferredCall?.[0]).toEqual(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            {
              OR: expect.arrayContaining([
                { status: { in: ["SUBMITTING", "DEFERRED"] } },
                { status: "ACCEPTED", queueId: null },
              ]),
            },
          ]),
        }),
      }),
    );
  });

  it("allows a final bounce to replace provisional SMTP acceptance", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const findMany = vi
      .fn()
      .mockResolvedValue([{ emailId: "email-1", attempt: 1 }]);
    const db = { deliveryRecipient: { updateMany, findMany } } as any;

    await reconcilePostfixLogs(
      db,
      [
        "postfix/cleanup[12]: BOUNCEQ1: message-id=<email-1.1@dz23.local>",
        "postfix/smtp[13]: BOUNCEQ1: to=<bounced@example.net>, status=bounced (550 rejected)",
      ],
      { attempt: 1 },
    );

    const bouncedCall = updateMany.mock.calls.find(
      ([input]) => input.data?.status === "BOUNCED",
    );
    expect(bouncedCall?.[0]).toEqual(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            expect.objectContaining({
              status: {
                in: ["SUBMITTING", "DEFERRED", "ACCEPTED", "BOUNCED"],
              },
            }),
          ]),
        }),
        data: {
          queueId: "BOUNCEQ1",
          status: "BOUNCED",
          errorCode: "POSTFIX_BOUNCED",
        },
      }),
    );
  });

  it("correlates an accepted Postfix message before SMTP response persistence", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const findMany = vi
      .fn()
      .mockResolvedValue([{ emailId: "email-1", attempt: 1 }]);
    const db = { deliveryRecipient: { updateMany, findMany } } as any;

    await expect(
      reconcilePostfixLogs(
        db,
        ["postfix/cleanup[12]: A8BF92E4CF0: message-id=<email-1@dz23.local>"],
        { attempt: 1 },
      ),
    ).resolves.toEqual({ messageRows: 1, deliveryRows: 0 });
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          attempt: 1,
          OR: expect.arrayContaining([{ dz23MessageId: "email-1" }]),
        }),
        data: {
          queueId: "A8BF92E4CF0",
          transportMessageId: "<email-1@dz23.local>",
        },
      }),
    );
  });

  it("uses the durable per-attempt transport id without a caller-supplied attempt", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const findMany = vi
      .fn()
      .mockResolvedValue([{ emailId: "email-1", attempt: 2 }]);
    const db = { deliveryRecipient: { updateMany, findMany } } as any;

    await expect(
      reconcilePostfixLogs(
        db,
        [
          "postfix/cleanup[12]: A8BF92E4CF0: message-id=<email-1.2@dz23.local>",
          "postfix/smtp[13]: A8BF92E4CF0: to=<ok@example.net>, status=sent (250)",
        ],
        {},
      ),
    ).resolves.toEqual({ messageRows: 1, deliveryRows: 1 });

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ emailId: "email-1", attempt: 2 }),
        data: expect.objectContaining({ queueId: "A8BF92E4CF0" }),
      }),
    );
  });

  it("does not update multiple attempts when the log lacks an unambiguous attempt", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 2 });
    const findMany = vi.fn().mockResolvedValue([
      { emailId: "email-1", attempt: 1 },
      { emailId: "email-1", attempt: 2 },
    ]);
    const db = { deliveryRecipient: { updateMany, findMany } } as any;

    await expect(
      reconcilePostfixLogs(
        db,
        [
          "postfix/smtp[13]: A8BF92E4CF0: to=<same@example.net>, status=sent (250)",
        ],
        {},
      ),
    ).resolves.toEqual({
      messageRows: 0,
      deliveryRows: 0,
      ambiguousEvents: 1,
    });
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("resolves an ambiguous attempt only after all MTA deliveries are sent", async () => {
    const recipientUpdate = vi.fn().mockResolvedValue({ count: 2 });
    const recipientFind = vi.fn().mockResolvedValue([
      { status: "ACCEPTED", transportMessageId: "<abc@example.test>" },
      { status: "ACCEPTED", transportMessageId: "<abc@example.test>" },
    ]);
    const outboxUpdate = vi.fn().mockResolvedValue({ count: 1 });
    const emailUpdate = vi.fn().mockResolvedValue({ count: 1 });
    const emailFindUnique = vi.fn().mockResolvedValue({
      teamId: 7,
      id: "email-1",
      from: "Sender <sender@example.test>",
      to: ["recipient@example.test"],
      campaignId: null,
      contactId: null,
      domainId: null,
      subject: "Test",
    });
    const emailEventCreate = vi.fn().mockResolvedValue({});
    const db = {
      deliveryRecipient: {
        updateMany: recipientUpdate,
        findMany: recipientFind,
      },
      mailOutbox: { updateMany: outboxUpdate },
      email: { updateMany: emailUpdate, findUnique: emailFindUnique },
      emailEvent: { create: emailEventCreate },
      $transaction: vi.fn(async (callback: (tx: any) => unknown) =>
        callback({
          mailOutbox: { updateMany: outboxUpdate },
          email: { updateMany: emailUpdate, findUnique: emailFindUnique },
          emailEvent: { create: emailEventCreate },
        }),
      ),
    } as any;

    await expect(
      reconcilePostfixAttempt(
        db,
        [
          "postfix/cleanup[12]: A8BF92E4CF0: message-id=<abc@example.test>",
          "postfix/smtp[13]: A8BF92E4CF0: to=<ok@example.net>, status=sent (250)",
        ],
        { emailId: "email-1", attempt: 1 },
      ),
    ).resolves.toMatchObject({
      resolution: {
        resolved: true,
        transportMessageId: "<abc@example.test>",
      },
    });
    expect(outboxUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          emailId: "email-1",
          status: "PROCESSING",
          submissionStartedAt: { not: null },
        },
      }),
    );
    expect(emailEventCreate).toHaveBeenCalledWith({
      data: {
        emailId: "email-1",
        teamId: 7,
        status: "SENT",
        data: {
          transport: "smtp",
          transportMessageId: "<abc@example.test>",
        },
      },
    });
  });
});
