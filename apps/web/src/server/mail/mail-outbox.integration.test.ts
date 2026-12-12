import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "~/server/db";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
  resetRedis,
} from "~/test/integration/helpers";
import {
  claimRecoverableMailOutbox,
  markMailOutboxCompleted,
  markMailOutboxEnqueued,
  markMailOutboxProcessing,
  stageMailOutbox,
} from "./mail-outbox";

const describeIntegration = integrationEnabled ? describe : describe.skip;

describeIntegration("mail outbox persistence", () => {
  let teamId: number;
  let emailId: string;

  beforeEach(async () => {
    await resetDatabase();
    teamId = (await createTeam()).id;
    const email = await db.email.create({
      data: {
        teamId,
        from: "sender@example.com",
        to: ["recipient@example.com"],
        subject: "outbox integration",
        html: "<p>outbox</p>",
        text: "outbox",
      },
    });
    emailId = email.id;
  });

  afterAll(async () => {
    await closeIntegrationConnections();
  });

  it("survives Redis-independent staging and reclaims a stale worker lease", async () => {
    await stageMailOutbox(db, {
      emailId,
      teamId,
      region: "us-east-1",
      transactional: true,
      content: { text: "outbox" },
    });
    await resetRedis();

    const staged = await db.mailOutbox.findUniqueOrThrow({
      where: { emailId },
    });
    expect(staged.status).toBe("PENDING");
    expect(staged.payload).toMatchObject({ emailId, transactional: true });

    const claimed = await claimRecoverableMailOutbox(db);
    expect(claimed.map((row) => row.emailId)).toEqual([emailId]);

    await markMailOutboxEnqueued(db, emailId);
    await markMailOutboxProcessing(db, emailId);

    const recovered = await claimRecoverableMailOutbox(db, {
      now: new Date(Date.now() + 121_000),
      leaseMs: 120_000,
    });
    expect(recovered.map((row) => row.emailId)).toEqual([emailId]);

    await markMailOutboxCompleted(db, emailId);
    await expect(
      db.mailOutbox.findUniqueOrThrow({ where: { emailId } }),
    ).resolves.toMatchObject({ status: "COMPLETED", emailId });
  });

  it("keeps one durable row for repeated staging of the same email", async () => {
    await stageMailOutbox(db, {
      emailId,
      teamId,
      region: "us-east-1",
      transactional: false,
    });
    await stageMailOutbox(db, {
      emailId,
      teamId,
      region: "us-east-1",
      transactional: false,
      content: { html: "updated" },
    });

    await expect(db.mailOutbox.count({ where: { emailId } })).resolves.toBe(1);
    await expect(
      db.mailOutbox.findUniqueOrThrow({ where: { emailId } }),
    ).resolves.toMatchObject({
      status: "PENDING",
      payload: { emailId, content: { html: "updated" } },
    });
  });
});
