import { describe, expect, it, vi } from "vitest";
const { emitOwnedSmtpSentWebhook } = vi.hoisted(() => ({
  emitOwnedSmtpSentWebhook: vi.fn(),
}));
vi.mock("../service/owned-smtp-webhook", () => ({
  emitOwnedSmtpSentWebhook,
}));
import {
  claimRecoverableMailOutbox,
  markMailOutboxCompleted,
  markMailOutboxEnqueued,
  markMailOutboxFailed,
  markMailOutboxPending,
  markMailOutboxProcessing,
  markMailOutboxSubmissionStarted,
  resolveAmbiguousMailOutbox,
  stageMailOutbox,
} from "./mail-outbox";

function makeDb(rows: any[] = []) {
  const mailOutbox = {
    create: vi.fn().mockResolvedValue({ id: "outbox-1" }),
    findMany: vi.fn().mockResolvedValue(rows),
    findUnique: vi.fn().mockResolvedValue(undefined),
    update: vi.fn().mockResolvedValue({ id: "outbox-1" }),
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
  };
  return {
    mailOutbox,
    $transaction: vi.fn(
      async (callback: (tx: { mailOutbox: typeof mailOutbox }) => unknown) =>
        callback({ mailOutbox }),
    ),
  } as any;
}

describe("mail outbox", () => {
  it("stages a replayable payload before Redis is used", async () => {
    const db = makeDb();

    await stageMailOutbox(db, {
      emailId: "email-1",
      teamId: 7,
      region: "us-east-1",
      transactional: true,
      delay: 5000,
      content: { text: "hello" },
    });

    expect(db.mailOutbox.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          emailId: "email-1",
          status: "PENDING",
          payload: expect.objectContaining({
            emailId: "email-1",
            content: { text: "hello" },
          }),
        }),
      }),
    );
  });

  it("does not reopen a completed intent during a replay", async () => {
    const db = makeDb();
    db.mailOutbox.findUnique
      .mockResolvedValueOnce({
        id: "outbox-1",
        emailId: "email-1",
        status: "PENDING",
      })
      .mockResolvedValueOnce({
        id: "outbox-1",
        emailId: "email-1",
        status: "COMPLETED",
      });
    db.mailOutbox.updateMany.mockResolvedValueOnce({ count: 0 });

    await stageMailOutbox(db, {
      emailId: "email-1",
      teamId: 7,
      region: "us-east-1",
      transactional: true,
    });

    expect(db.mailOutbox.create).not.toHaveBeenCalled();
    expect(db.mailOutbox.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { emailId: "email-1", status: { not: "COMPLETED" } },
      }),
    );
  });

  it("claims pending and stale processing rows for restart recovery", async () => {
    const rows = [
      {
        id: "outbox-1",
        emailId: "email-1",
        status: "PENDING",
        payload: {
          emailId: "email-1",
          teamId: 7,
          region: "us-east-1",
          transactional: true,
        },
      },
      {
        id: "outbox-2",
        emailId: "email-2",
        status: "PROCESSING",
        lockedAt: new Date("2026-12-12T18:00:00.000Z"),
        payload: {
          emailId: "email-2",
          teamId: 7,
          region: "us-east-1",
          transactional: false,
        },
      },
    ];
    const db = makeDb(rows);
    const claimed = await claimRecoverableMailOutbox(db, {
      now: new Date("2026-12-12T19:00:00.000Z"),
      leaseMs: 120_000,
    });

    expect(claimed).toHaveLength(2);
    expect(db.mailOutbox.updateMany).toHaveBeenCalledTimes(2);
    expect(db.mailOutbox.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "outbox-1", status: "PENDING" },
        data: expect.objectContaining({ status: "DISPATCHING" }),
      }),
    );
  });

  it("does not replay a stale row after SMTP submission started", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const db = {
      mailOutbox: { findMany, updateMany },
    } as any;
    const startedAt = new Date("2026-12-13T12:00:00.000Z");

    await expect(
      markMailOutboxSubmissionStarted(db, "email-ambiguous", startedAt),
    ).resolves.toEqual({ count: 1 });
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        emailId: "email-ambiguous",
        status: "PROCESSING",
        submissionStartedAt: null,
      },
      data: { submissionStartedAt: startedAt },
    });

    await claimRecoverableMailOutbox(db, {
      now: new Date("2026-12-13T12:03:00.000Z"),
      leaseMs: 120_000,
    });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: expect.arrayContaining([
            expect.objectContaining({
              status: { in: ["DISPATCHING", "PROCESSING"] },
              submissionStartedAt: null,
            }),
          ]),
        }),
      }),
    );
  });

  it("finalizes an ambiguous outbox only when every recipient is accepted", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const emailUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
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
        findMany: vi.fn().mockResolvedValue([
          { status: "ACCEPTED", transportMessageId: "<email-1@dz23.local>" },
          { status: "ACCEPTED", transportMessageId: "<email-1@dz23.local>" },
        ]),
      },
      mailOutbox: { updateMany },
      email: { updateMany: emailUpdateMany, findUnique: emailFindUnique },
      emailEvent: { create: emailEventCreate },
      $transaction: vi.fn(async (callback: (tx: any) => unknown) =>
        callback({
          mailOutbox: { updateMany },
          email: { updateMany: emailUpdateMany, findUnique: emailFindUnique },
          emailEvent: { create: emailEventCreate },
        }),
      ),
    } as any;

    await expect(
      resolveAmbiguousMailOutbox(db, {
        emailId: "email-1",
        attempt: 1,
        now: new Date("2026-12-13T20:00:00.000Z"),
      }),
    ).resolves.toEqual({
      resolved: true,
      transportMessageId: "<email-1@dz23.local>",
    });
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          emailId: "email-1",
          status: "PROCESSING",
          submissionStartedAt: { not: null },
        },
      }),
    );
    expect(emailUpdateMany).toHaveBeenCalledWith({
      where: { id: "email-1" },
      data: { latestStatus: "SENT", sesEmailId: "<email-1@dz23.local>" },
    });
    expect(emailEventCreate).toHaveBeenCalledWith({
      data: {
        emailId: "email-1",
        teamId: 7,
        status: "SENT",
        data: {
          transport: "smtp",
          transportMessageId: "<email-1@dz23.local>",
        },
      },
    });
  });

  it("does not resolve an ambiguous outbox with a deferred recipient", async () => {
    const db = {
      deliveryRecipient: {
        findMany: vi.fn().mockResolvedValue([
          { status: "ACCEPTED", transportMessageId: "<email-1@dz23.local>" },
          { status: "DEFERRED", transportMessageId: "<email-1@dz23.local>" },
        ]),
      },
      mailOutbox: { updateMany: vi.fn() },
      email: { updateMany: vi.fn(), findUnique: vi.fn() },
      emailEvent: { create: vi.fn() },
      $transaction: vi.fn(),
    } as any;

    await expect(
      resolveAmbiguousMailOutbox(db, { emailId: "email-1", attempt: 1 }),
    ).resolves.toEqual({ resolved: false, reason: "RECIPIENT_NOT_ACCEPTED" });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("terminalizes accepted plus bounced recipients as a failed outbox", async () => {
    const recipientFind = vi.fn().mockResolvedValue([
      { status: "ACCEPTED", transportMessageId: "<email-1@dz23.local>" },
      { status: "BOUNCED", transportMessageId: "<email-1@dz23.local>" },
    ]);
    const outboxUpdate = vi.fn().mockResolvedValue({ count: 1 });
    const emailUpdate = vi.fn().mockResolvedValue({ count: 1 });
    const emailEventCreate = vi.fn().mockResolvedValue({});
    const db = {
      deliveryRecipient: { findMany: recipientFind },
      mailOutbox: { updateMany: outboxUpdate },
      email: {
        updateMany: emailUpdate,
        findUnique: vi.fn().mockResolvedValue({ teamId: 7 }),
      },
      emailEvent: { create: emailEventCreate },
      $transaction: vi.fn(async (callback: (tx: any) => unknown) =>
        callback({
          mailOutbox: { updateMany: outboxUpdate },
          email: { updateMany: emailUpdate },
          emailEvent: { create: emailEventCreate },
        }),
      ),
    } as any;

    await expect(
      resolveAmbiguousMailOutbox(db, {
        emailId: "email-1",
        attempt: 1,
        now: new Date("2026-12-19T20:00:00.000Z"),
      }),
    ).resolves.toEqual({
      resolved: true,
      failed: true,
      reason: "POSTFIX_BOUNCED",
    });
    expect(outboxUpdate).toHaveBeenCalledWith({
      where: {
        emailId: "email-1",
        status: "PROCESSING",
        submissionStartedAt: { not: null },
      },
      data: {
        status: "FAILED",
        processedAt: new Date("2026-12-19T20:00:00.000Z"),
        lockedAt: null,
        lastError: "POSTFIX_BOUNCED",
      },
    });
    expect(emailUpdate).toHaveBeenCalledWith({
      where: { id: "email-1" },
      data: { latestStatus: "FAILED" },
    });
    expect(emailEventCreate).toHaveBeenCalledWith({
      data: {
        emailId: "email-1",
        teamId: 7,
        status: "FAILED",
        data: { transport: "smtp", reason: "POSTFIX_BOUNCED" },
      },
    });
    expect(emitOwnedSmtpSentWebhook).not.toHaveBeenCalled();
  });

  it("keeps terminal and dispatch transitions explicit", async () => {
    const db = makeDb();
    await markMailOutboxEnqueued(db, "email-1");
    await markMailOutboxProcessing(db, "email-1");
    await markMailOutboxCompleted(db, "email-1");
    await markMailOutboxPending(db, "email-1", "redis unavailable");
    await markMailOutboxFailed(db, "email-1", new Error("terminal"));

    expect(db.mailOutbox.updateMany).toHaveBeenCalledTimes(5);
    expect(db.mailOutbox.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          emailId: "email-1",
          status: { in: ["PENDING", "DISPATCHING", "ENQUEUED"] },
        },
      }),
    );
    expect(db.mailOutbox.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { emailId: "email-1", status: "PROCESSING" },
      }),
    );
    expect(db.mailOutbox.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          emailId: "email-1",
          status: { not: "COMPLETED" },
        },
        data: expect.objectContaining({
          status: "FAILED",
          lastError: "terminal",
        }),
      }),
    );
    expect(db.mailOutbox.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          emailId: "email-1",
          status: { in: ["PENDING", "DISPATCHING", "ENQUEUED", "PROCESSING"] },
        },
      }),
    );
  });

  it("does not reopen a completed outbox row when a stale job is paused", async () => {
    const db = makeDb();
    await markMailOutboxPending(db, "email-1", "SEND module disabled");

    expect(db.mailOutbox.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          emailId: "email-1",
          status: { in: ["PENDING", "DISPATCHING", "ENQUEUED", "PROCESSING"] },
        },
      }),
    );
  });

  it("can claim future rows for restart recovery without losing their schedule", async () => {
    const availableAt = new Date("2026-12-12T20:00:00.000Z");
    const db = makeDb([
      {
        id: "outbox-future",
        emailId: "email-future",
        status: "PENDING",
        availableAt,
        payload: {
          emailId: "email-future",
          teamId: 7,
          region: "us-east-1",
          transactional: true,
        },
      },
    ]);

    await expect(
      claimRecoverableMailOutbox(db, {
        now: new Date("2026-12-12T19:00:00.000Z"),
        includeFuture: true,
      }),
    ).resolves.toHaveLength(1);
    expect(db.mailOutbox.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.not.objectContaining({
          availableAt: { lte: expect.any(Date) },
        }),
      }),
    );
  });

  it("fences terminal transitions to the active worker lease", async () => {
    const db = makeDb();
    const leaseToken = "active-attempt-token";

    await markMailOutboxProcessing(db, "email-1", leaseToken);
    await markMailOutboxSubmissionStarted(
      db,
      "email-1",
      new Date("2026-12-22T19:00:00.000Z"),
      leaseToken,
    );
    await markMailOutboxCompleted(db, "email-1", leaseToken);
    await markMailOutboxFailed(db, "email-1", new Error("late worker"), leaseToken);

    expect(db.mailOutbox.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          emailId: "email-1",
          leaseToken,
        }),
      }),
    );
  });
});
