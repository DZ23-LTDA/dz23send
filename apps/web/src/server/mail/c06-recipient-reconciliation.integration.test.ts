import { DomainStatus, SuppressionReason } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "~/server/db";
import { EmailQueueService } from "~/server/service/email-queue-service";
import { sendEmail } from "~/server/service/email-service";
import { SuppressionService } from "~/server/service/suppression-service";
import { stageMailOutbox } from "./mail-outbox";
import { stageDeliveryRecipients } from "./delivery-recipients";
import { consumePostfixLogChunk } from "./postfix-log-cursor";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
  resetRedis,
} from "~/test/integration/helpers";

const describeIntegration = integrationEnabled ? describe : describe.skip;

describeIntegration("C06 recipient reconciliation", () => {
  let teamId: number;

  beforeEach(async () => {
    await resetDatabase();
    await resetRedis();

    const team = await createTeam({
      name: "C06 reconciliation fixture",
      freePlanAllowed: true,
    });
    teamId = team.id;
    await db.domain.create({
      data: {
        name: "example.test",
        teamId,
        status: DomainStatus.SUCCESS,
        publicKey: "c06-reconciliation-key",
        region: "us-east-1",
      },
    });

    vi.spyOn(EmailQueueService, "queueEmail").mockImplementation(
      async (
        emailId,
        queuedTeamId,
        region,
        transactional,
        unsubUrl,
        delay,
        content,
        inReplyToMessageId,
      ) => {
        await stageMailOutbox(db, {
          emailId,
          teamId: queuedTeamId,
          region,
          transactional,
          unsubUrl,
          delay,
          content,
          inReplyToMessageId,
        });
      },
    );
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await closeIntegrationConnections();
  });

  it("keeps suppression without queue-id and reconciles mixed recipient states across replay", async () => {
    await SuppressionService.addSuppression({
      email: "suppressed@example.net",
      teamId,
      reason: SuppressionReason.MANUAL,
      source: "c06-fixture",
    });

    const email = await sendEmail({
      teamId,
      from: "sender@example.test",
      to: [
        "accepted@example.net",
        "deferred@example.net",
        "suppressed@example.net",
      ],
      subject: "C06 mixed recipients",
      text: "C06 reconciliation",
      mailboxSendKey: "c06-mixed-recipients",
    });

    expect(email.to).toEqual(["accepted@example.net", "deferred@example.net"]);
    await expect(
      db.deliveryRecipient.findFirst({
        where: { emailId: email.id, address: "suppressed@example.net" },
      }),
    ).resolves.toBeNull();

    await stageDeliveryRecipients(db, {
      emailId: email.id,
      teamId,
      attempt: 1,
      recipients: {
        to: ["accepted@example.net", "deferred@example.net"],
        cc: [],
        bcc: [],
      },
    });
    await db.deliveryRecipient.updateMany({
      where: { emailId: email.id, attempt: 1 },
      data: { transportMessageId: "<c06@example.test>" },
    });
    await db.mailOutbox.update({
      where: { emailId: email.id },
      data: {
        status: "PROCESSING",
        submissionStartedAt: new Date("2026-12-14T01:00:00.000Z"),
      },
    });

    const firstChunk = [
      "postfix/cleanup[12]: C06Q1: message-id=<c06@example.test>",
      "postfix/smtp[13]: C06Q1: to=<accepted@example.net>, status=sent (250 2.0.0 queued)",
      "postfix/smtp[14]: C06Q1: to=<deferred@example.net>, status=deferred (connect timeout)",
    ];
    await expect(
      consumePostfixLogChunk(db, {
        source: "c06-fixture",
        startOffset: 0n,
        nextOffset: 512n,
        attempt: 1,
        lines: firstChunk,
      }),
    ).resolves.toMatchObject({
      advanced: false,
      expectedOffset: 0n,
      resolved: 0,
      ambiguous: 1,
    });

    await expect(
      db.deliveryRecipient.findMany({
        where: { emailId: email.id },
        orderBy: { address: "asc" },
        select: { address: true, queueId: true, status: true },
      }),
    ).resolves.toEqual([
      { address: "accepted@example.net", queueId: "C06Q1", status: "ACCEPTED" },
      { address: "deferred@example.net", queueId: "C06Q1", status: "DEFERRED" },
    ]);

    await expect(
      consumePostfixLogChunk(db, {
        source: "c06-fixture",
        startOffset: 0n,
        nextOffset: 512n,
        attempt: 1,
        lines: firstChunk,
      }),
    ).resolves.toMatchObject({ advanced: false, expectedOffset: 0n });

    await expect(
      consumePostfixLogChunk(db, {
        source: "c06-fixture",
        startOffset: 0n,
        nextOffset: 1024n,
        attempt: 1,
        lines: [
          "postfix/cleanup[12]: C06Q1: message-id=<c06@example.test>",
          "postfix/smtp[14]: C06Q1: to=<deferred@example.net>, status=sent (250 2.0.0 queued)",
        ],
      }),
    ).resolves.toMatchObject({ advanced: true, resolved: 1, ambiguous: 0 });

    await expect(
      db.mailOutbox.findUniqueOrThrow({ where: { emailId: email.id } }),
    ).resolves.toMatchObject({
      status: "COMPLETED",
    });
    await expect(
      db.email.findUniqueOrThrow({ where: { id: email.id } }),
    ).resolves.toMatchObject({
      latestStatus: "SENT",
      sesEmailId: "<c06@example.test>",
    });
    await expect(
      db.deliveryRecipient.count({
        where: { emailId: email.id, queueId: "C06Q1", status: "ACCEPTED" },
      }),
    ).resolves.toBe(2);

    console.log(
      `c06_reconciliation email=${email.id} queue_id=C06Q1 accepted=2 suppressed_without_queue_id=1 replay_rejected=true`,
    );
  });

  it("refuses to reconcile a log chunk when two attempts share the same address", async () => {
    const email = await sendEmail({
      teamId,
      from: "sender@example.test",
      to: ["retry@example.net"],
      subject: "C06 attempt isolation",
      text: "C06 attempt isolation",
      mailboxSendKey: "c06-attempt-isolation",
    });

    await stageDeliveryRecipients(db, {
      emailId: email.id,
      teamId,
      attempt: 1,
      recipients: { to: ["retry@example.net"], cc: [], bcc: [] },
    });
    await stageDeliveryRecipients(db, {
      emailId: email.id,
      teamId,
      attempt: 2,
      recipients: { to: ["retry@example.net"], cc: [], bcc: [] },
    });

    await expect(
      consumePostfixLogChunk(db, {
        source: "c06-attempt-isolation",
        startOffset: 0n,
        nextOffset: 256n,
        lines: [
          `postfix/cleanup[12]: C06Q2: message-id=<${email.id}@dz23.local>`,
          "postfix/smtp[13]: C06Q2: to=<retry@example.net>, status=sent (250 2.0.0 queued)",
        ],
      }),
    ).resolves.toMatchObject({
      advanced: true,
      messageRows: 0,
      deliveryRows: 0,
      ambiguousEvents: 1,
      resolved: 0,
    });

    await expect(
      db.deliveryRecipient.findMany({
        where: { emailId: email.id },
        orderBy: { attempt: "asc" },
        select: { attempt: true, queueId: true, status: true },
      }),
    ).resolves.toEqual([
      { attempt: 1, queueId: null, status: "SUBMITTING" },
      { attempt: 2, queueId: null, status: "SUBMITTING" },
    ]);
  });
});
