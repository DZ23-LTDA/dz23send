import { ApiPermission, DomainStatus } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "~/server/public-api";
import { db } from "~/server/db";
import { addApiKey } from "~/server/service/api-service";
import { EmailQueueService } from "~/server/service/email-queue-service";
import { sendEmail } from "~/server/service/email-service";
import { stageMailOutbox } from "~/server/mail/mail-outbox";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
  resetRedis,
} from "~/test/integration/helpers";

const describeIntegration = integrationEnabled ? describe : describe.skip;

describeIntegration("DZ23 send policy convergence", () => {
  let teamId: number;
  let apiKey: string;

  beforeEach(async () => {
    await resetDatabase();
    await resetRedis();

    const team = await createTeam({ name: "C04 convergence fixture" });
    teamId = team.id;

    const domain = await db.domain.create({
      data: {
        name: "example.test",
        teamId,
        status: DomainStatus.SUCCESS,
        publicKey: "c04-fixture-public-key",
        region: "us-east-1",
      },
    });

    apiKey = await addApiKey({
      name: "C04 fixture key",
      permission: ApiPermission.SENDING,
      teamId,
      domainId: domain.id,
    });

    // Keep this test focused on the shared policy and durable hand-off. The
    // SMTP boundary and worker are exercised by their own integration suites;
    // this implementation still uses the real sendEmail and real outbox
    // transaction instead of replacing either with an in-memory fake.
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

  it("stages API and mailbox sends through the same durable boundary", async () => {
    const apiResponse = await app.request("http://localhost/api/v1/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": "c04-api-fixture",
      },
      body: JSON.stringify({
        to: "api-recipient@example.test",
        from: "sender@example.test",
        subject: "C04 API path",
        text: "API path",
      }),
    });

    expect(apiResponse.status).toBe(200);
    const apiBody = (await apiResponse.json()) as { emailId?: string };
    expect(apiBody.emailId).toEqual(expect.any(String));

    const mailboxEmail = await sendEmail({
      teamId,
      to: "mailbox-recipient@example.test",
      from: "sender@example.test",
      subject: "C04 mailbox path",
      text: "Mailbox path",
      mailboxSendKey: "c04-mailbox-fixture",
    });

    const rows = await db.email.findMany({
      where: { id: { in: [apiBody.emailId!, mailboxEmail.id] } },
      include: { mailOutbox: true },
      orderBy: { createdAt: "asc" },
    });

    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.mailOutbox?.emailId)).toEqual(
      expect.arrayContaining([apiBody.emailId, mailboxEmail.id]),
    );
    expect(rows.every((row) => row.mailOutbox?.status === "PENDING")).toBe(
      true,
    );
    expect(rows.map((row) => row.from)).toEqual([
      "sender@example.test",
      "sender@example.test",
    ]);
  });
});
