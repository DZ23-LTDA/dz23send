import { spawnSync } from "node:child_process";
import { DomainStatus } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { env } from "~/env";
import { db } from "~/server/db";
import { EmailQueueService } from "~/server/service/email-queue-service";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
  resetRedis,
} from "~/test/integration/helpers";
import { markMailOutboxProcessing } from "./mail-outbox";
import { reconcilePostfixChunk } from "./postfix-reconciler";

const describeRealMta =
  integrationEnabled &&
  process.env.RUN_REAL_MTA === "true" &&
  Boolean(process.env.DZ23_POSTFIX_CONTAINER)
    ? describe
    : describe.skip;
const REAL_MTA_REGION = "dz23-real-postfix-fixture";

function readPostfixLog(container: string) {
  const result = spawnSync(
    "docker",
    ["exec", container, "cat", "/var/log/dz23-postfix/mail.log"],
    { encoding: "utf8", windowsHide: true },
  );
  if (result.status !== 0) {
    throw new Error(
      `could not read Postfix log: ${result.stderr || result.status}`,
    );
  }
  return result.stdout;
}

function runningRedisContainer(port: number) {
  const result = spawnSync(
    "docker",
    ["ps", "--filter", `publish=${port}`, "--format", "{{.ID}}"],
    { encoding: "utf8", windowsHide: true },
  );
  if (result.status !== 0) {
    throw new Error(`docker ps failed: ${result.stderr || result.status}`);
  }
  const container = result.stdout.trim().split(/\s+/)[0];
  if (!container) throw new Error(`No Redis container publishes port ${port}`);
  return container;
}

function dockerContainer(action: "stop" | "start", container: string) {
  const result = spawnSync("docker", [action, container], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.status !== 0) {
    throw new Error(
      `docker ${action} failed: ${result.stderr || result.status}`,
    );
  }
}

async function waitFor<T>(read: () => Promise<T>, done: (value: T) => boolean) {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const value = await read();
    if (done(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Timed out waiting for real Postfix evidence");
}

describeRealMta("durable outbox against real Postfix", () => {
  const previous = {
    transport: env.DZ23_MAIL_TRANSPORT,
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    ignoreTls: env.SMTP_IGNORE_TLS,
    region: env.AWS_DEFAULT_REGION,
  };

  beforeEach(async () => {
    await resetDatabase();
    await resetRedis();
  });

  afterAll(async () => {
    const workers = (
      EmailQueueService as unknown as {
        transactionalWorker: Map<string, { close: () => Promise<void> }>;
      }
    ).transactionalWorker;
    await workers.get(REAL_MTA_REGION)?.close();
    (env as unknown as Record<string, unknown>).DZ23_MAIL_TRANSPORT =
      previous.transport;
    (env as unknown as Record<string, unknown>).SMTP_HOST = previous.host;
    (env as unknown as Record<string, unknown>).SMTP_PORT = previous.port;
    (env as unknown as Record<string, unknown>).SMTP_SECURE = previous.secure;
    (env as unknown as Record<string, unknown>).SMTP_IGNORE_TLS =
      previous.ignoreTls;
    (env as unknown as Record<string, unknown>).AWS_DEFAULT_REGION =
      previous.region;
    await closeIntegrationConnections();
  });

  it("correlates a recovered outbox email with a real Postfix queue-ID", async () => {
    const mutableEnv = env as unknown as Record<string, unknown>;
    mutableEnv.DZ23_MAIL_TRANSPORT = "smtp";
    mutableEnv.SMTP_HOST = "127.0.0.1";
    mutableEnv.SMTP_PORT = 11025;
    mutableEnv.SMTP_SECURE = false;
    mutableEnv.SMTP_IGNORE_TLS = true;
    mutableEnv.AWS_DEFAULT_REGION = REAL_MTA_REGION;

    const team = await createTeam({
      name: "Real Postfix recovery fixture",
      plan: "BASIC",
      freePlanAllowed: true,
    });
    const domain = await db.domain.create({
      data: {
        name: "recovery.example.test",
        teamId: team.id,
        status: DomainStatus.SUCCESS,
        publicKey: "real-postfix-public-key",
        region: REAL_MTA_REGION,
      },
    });
    const email = await db.email.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        from: "sender@recovery.example.test",
        to: ["inbox@example.test"],
        subject: "real Postfix outbox recovery",
        text: "real Postfix recovery payload",
      },
    });
    EmailQueueService.initializeQueue(REAL_MTA_REGION, 1, 100);
    (EmailQueueService as unknown as { initialized: boolean }).initialized =
      true;
    await EmailQueueService.queueEmail(
      email.id,
      team.id,
      REAL_MTA_REGION,
      true,
      undefined,
      60_000,
      { text: "real Postfix recovery payload" },
    );
    const queues = EmailQueueService as unknown as {
      transactionalQueue: Map<
        string,
        {
          getJob: (
            id: string,
          ) => Promise<{ remove: () => Promise<void> } | null>;
          close: () => Promise<void>;
        }
      >;
      transactionalWorker: Map<
        string,
        { close: (force?: boolean) => Promise<void> }
      >;
    };
    const queuedJob = await queues.transactionalQueue
      .get(REAL_MTA_REGION)
      ?.getJob(email.id);
    expect(queuedJob).toBeDefined();
    await markMailOutboxProcessing(db, email.id);
    const worker = queues.transactionalWorker.get(REAL_MTA_REGION);
    expect(worker).toBeDefined();
    await worker!.close(true);
    await queuedJob!.remove();
    await db.mailOutbox.update({
      where: { emailId: email.id },
      data: {
        availableAt: new Date(Date.now() - 121_000),
        lockedAt: new Date(Date.now() - 121_000),
      },
    });

    const redisContainer = runningRedisContainer(
      Number(new URL(env.REDIS_URL).port || 6379),
    );
    dockerContainer("stop", redisContainer);
    try {
      await expect(
        db.mailOutbox.findUniqueOrThrow({ where: { emailId: email.id } }),
      ).resolves.toMatchObject({ status: "PROCESSING" });
    } finally {
      dockerContainer("start", redisContainer);
    }

    await queues.transactionalQueue.get(REAL_MTA_REGION)?.close();
    queues.transactionalQueue.delete(REAL_MTA_REGION);
    queues.transactionalWorker.delete(REAL_MTA_REGION);
    (EmailQueueService as unknown as { initialized: boolean }).initialized =
      false;
    await EmailQueueService.init();

    const completed = await waitFor(
      () => db.mailOutbox.findUniqueOrThrow({ where: { emailId: email.id } }),
      (row) => row.status === "COMPLETED",
    );
    expect(completed.status).toBe("COMPLETED");
    expect(completed.attempts).toBe(2);

    const delivery = await db.deliveryRecipient.findFirstOrThrow({
      where: { emailId: email.id },
    });
    const transportMessageId = delivery.transportMessageId;
    expect(transportMessageId).toEqual(expect.any(String));
    if (!transportMessageId)
      throw new Error("SMTP message ID was not persisted");
    const messageId = await waitFor<RegExpMatchArray | null>(
      async () => {
        const log = readPostfixLog(process.env.DZ23_POSTFIX_CONTAINER!);
        return log.match(
          new RegExp(
            String.raw`postfix/cleanup\[\d+\]: ([A-Z0-9]+): message-id=${transportMessageId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
          ),
        );
      },
      (match) => Boolean(match),
    );
    if (!messageId) throw new Error("Postfix queue-ID was not observed");
    const queueId = messageId[1]!;
    const logLines = readPostfixLog(process.env.DZ23_POSTFIX_CONTAINER!)
      .split(/\r?\n/)
      .filter(
        (line) =>
          line.includes(`${queueId}:`) &&
          (line.includes("postfix/cleanup[") || line.includes("postfix/smtp[")),
      );
    expect(
      logLines.filter((line) => line.includes("postfix/cleanup[")).length,
    ).toBe(1);
    expect(
      logLines.filter((line) => line.includes("postfix/smtp[")).length,
    ).toBe(1);
    expect(logLines.some((line) => line.includes("status=sent"))).toBe(true);

    const reconciliation = await reconcilePostfixChunk(db, logLines, {
      attempt: delivery.attempt,
    });
    expect(reconciliation.deliveryRows).toBe(1);
    const replay = await reconcilePostfixChunk(db, logLines, {
      attempt: delivery.attempt,
    });
    expect(replay.deliveryRows).toBe(1);
    expect(replay.resolved).toBe(0);
    await expect(
      db.deliveryRecipient.findFirstOrThrow({ where: { emailId: email.id } }),
    ).resolves.toMatchObject({
      queueId,
      status: "ACCEPTED",
      transportMessageId,
    });
    expect(await db.mailOutbox.count({ where: { emailId: email.id } })).toBe(1);
    expect(
      await db.deliveryRecipient.count({ where: { emailId: email.id } }),
    ).toBe(1);
  }, 90_000);
});
