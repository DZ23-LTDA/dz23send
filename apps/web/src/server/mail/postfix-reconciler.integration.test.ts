import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "~/server/db";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
} from "~/test/integration/helpers";
import {
  markDeliveryAccepted,
  stageDeliveryRecipients,
} from "./delivery-recipients";
import { reconcilePostfixLogs } from "./postfix-reconciler";
import { consumePostfixLogChunk } from "./postfix-log-cursor";

const describeIntegration = integrationEnabled ? describe : describe.skip;

describeIntegration("Postfix recipient reconciliation", () => {
  let teamId: number;
  let emailId: string;

  beforeEach(async () => {
    await resetDatabase();
    teamId = (await createTeam()).id;
    const email = await db.email.create({
      data: {
        teamId,
        from: "sender@example.com",
        to: ["ok@example.net", "later@example.net"],
        subject: "reconcile integration",
        html: "<p>reconcile</p>",
        text: "reconcile",
      },
    });
    emailId = email.id;
    await stageDeliveryRecipients(db, {
      emailId,
      teamId,
      attempt: 1,
      recipients: {
        to: ["ok@example.net", "later@example.net"],
        cc: [],
        bcc: [],
      },
    });
    await markDeliveryAccepted(db, {
      emailId,
      attempt: 1,
      transportMessageId: "<abc@example.test>",
    });
  });

  afterAll(async () => {
    await closeIntegrationConnections();
  });

  it("persists one queue-ID and independent recipient outcomes", async () => {
    const result = await reconcilePostfixLogs(
      db,
      [
        "postfix/cleanup[12]: A8BF92E4CF0: message-id=<abc@example.test>",
        "postfix/smtp[13]: A8BF92E4CF0: to=<ok@example.net>, status=sent (250)",
        "postfix/smtp[14]: A8BF92E4CF0: to=<later@example.net>, status=deferred (connect timeout)",
      ],
      { attempt: 1 },
    );

    expect(result).toEqual({ messageRows: 2, deliveryRows: 2 });
    await expect(
      db.deliveryRecipient.findMany({
        where: { emailId },
        orderBy: { address: "asc" },
        select: { address: true, queueId: true, status: true, errorCode: true },
      }),
    ).resolves.toEqual([
      {
        address: "later@example.net",
        queueId: "A8BF92E4CF0",
        status: "DEFERRED",
        errorCode: "POSTFIX_DEFERRED",
      },
      {
        address: "ok@example.net",
        queueId: "A8BF92E4CF0",
        status: "ACCEPTED",
        errorCode: null,
      },
    ]);
  });

  it("persists one row per logical recipient across repeated staging", async () => {
    await stageDeliveryRecipients(db, {
      emailId,
      teamId,
      attempt: 1,
      recipients: {
        to: ["OK@example.net"],
        cc: ["later@example.net", "LATER@example.net"],
        bcc: ["ok@example.net"],
      },
    });

    await expect(
      db.deliveryRecipient.findMany({
        where: { emailId, attempt: 1 },
        orderBy: { address: "asc" },
        select: { address: true, kind: true },
      }),
    ).resolves.toEqual([
      { address: "later@example.net", kind: "TO" },
      { address: "ok@example.net", kind: "TO" },
    ]);
  });

  it("persists the collector offset and rejects a gap after restart", async () => {
    const first = await consumePostfixLogChunk(db, {
      source: "postfix-fixture",
      startOffset: 0n,
      nextOffset: 512n,
      attempt: 1,
      lines: [
        "postfix/cleanup[12]: A8BF92E4CF0: message-id=<abc@example.test>",
        "postfix/smtp[13]: A8BF92E4CF0: to=<ok@example.net>, status=sent (250)",
      ],
    });
    expect(first.advanced).toBe(true);

    const stale = await consumePostfixLogChunk(db, {
      source: "postfix-fixture",
      startOffset: 0n,
      nextOffset: 1024n,
      attempt: 1,
      lines: [
        "postfix/smtp[14]: A8BF92E4CF0: to=<later@example.net>, status=deferred (timeout)",
      ],
    });
    expect(stale).toMatchObject({ advanced: false, expectedOffset: 512n });
  });

  it("resolves a processing outbox through the cursor after Postfix accepts all recipients", async () => {
    const startedAt = new Date("2026-12-13T20:00:00.000Z");
    await db.mailOutbox.create({
      data: {
        emailId,
        teamId,
        region: "us-east-1",
        transactional: true,
        payload: { emailId, teamId, region: "us-east-1", transactional: true },
        status: "PROCESSING",
        lockedAt: startedAt,
        submissionStartedAt: startedAt,
      },
    });

    const result = await consumePostfixLogChunk(db, {
      source: "postfix-resolution-fixture",
      startOffset: 0n,
      nextOffset: 512n,
      attempt: 1,
      lines: [
        "postfix/cleanup[12]: A8BF92E4CF0: message-id=<abc@example.test>",
        "postfix/smtp[13]: A8BF92E4CF0: to=<ok@example.net>, status=sent (250)",
        "postfix/smtp[14]: A8BF92E4CF0: to=<later@example.net>, status=sent (250)",
      ],
    });

    expect(result).toMatchObject({
      advanced: true,
      resolved: 1,
      ambiguous: 0,
    });
    await expect(
      db.mailOutbox.findUniqueOrThrow({ where: { emailId } }),
    ).resolves.toMatchObject({
      status: "COMPLETED",
      submissionStartedAt: startedAt,
    });
    await expect(
      db.email.findUniqueOrThrow({ where: { id: emailId } }),
    ).resolves.toMatchObject({
      latestStatus: "SENT",
      sesEmailId: "<abc@example.test>",
    });
  });

  it("replays the same chunk after a collector restart without resolving twice", async () => {
    const startedAt = new Date("2026-12-13T20:00:00.000Z");
    await db.mailOutbox.create({
      data: {
        emailId,
        teamId,
        region: "us-east-1",
        transactional: true,
        payload: { emailId, teamId, region: "us-east-1", transactional: true },
        status: "PROCESSING",
        lockedAt: startedAt,
        submissionStartedAt: startedAt,
      },
    });
    const lines = [
      "postfix/cleanup[12]: A8BF92E4CF0: message-id=<abc@example.test>",
      "postfix/smtp[13]: A8BF92E4CF0: to=<ok@example.net>, status=sent (250)",
      "postfix/smtp[14]: A8BF92E4CF0: to=<later@example.net>, status=sent (250)",
    ];

    await expect(
      consumePostfixLogChunk(db, {
        source: "postfix-restart-fixture",
        startOffset: 0n,
        nextOffset: 512n,
        attempt: 1,
        lines,
      }),
    ).resolves.toMatchObject({ advanced: true, resolved: 1 });

    await expect(
      consumePostfixLogChunk(db, {
        source: "postfix-restart-fixture",
        startOffset: 0n,
        nextOffset: 512n,
        attempt: 1,
        lines,
      }),
    ).resolves.toMatchObject({ advanced: false, expectedOffset: 512n });
    await expect(
      db.mailOutbox.count({ where: { emailId, status: "COMPLETED" } }),
    ).resolves.toBe(1);
  });

  it("reports an ambiguous chunk without finalizing a deferred recipient", async () => {
    const startedAt = new Date("2026-12-13T20:00:00.000Z");
    await db.mailOutbox.create({
      data: {
        emailId,
        teamId,
        region: "us-east-1",
        transactional: true,
        payload: { emailId, teamId, region: "us-east-1", transactional: true },
        status: "PROCESSING",
        lockedAt: startedAt,
        submissionStartedAt: startedAt,
      },
    });
    await db.deliveryRecipient.updateMany({
      where: { emailId, address: "later@example.net", attempt: 1 },
      data: { status: "SUBMITTING" },
    });

    const result = await consumePostfixLogChunk(db, {
      source: "postfix-ambiguous-fixture",
      startOffset: 0n,
      nextOffset: 512n,
      attempt: 1,
      lines: [
        "postfix/cleanup[12]: A8BF92E4CF0: message-id=<abc@example.test>",
        "postfix/smtp[13]: A8BF92E4CF0: to=<ok@example.net>, status=sent (250)",
        "postfix/smtp[14]: A8BF92E4CF0: to=<later@example.net>, status=deferred (timeout)",
      ],
    });

    expect(result).toMatchObject({ advanced: true, resolved: 0, ambiguous: 1 });
    await expect(
      db.mailOutbox.findUniqueOrThrow({ where: { emailId } }),
    ).resolves.toMatchObject({ status: "PROCESSING" });
  });
});
