import { createServer, type Server, type Socket } from "node:net";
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
import {
  claimRecoverableMailOutbox,
  markMailOutboxEnqueued,
  markMailOutboxProcessing,
  stageMailOutbox,
} from "./mail-outbox";
import { reconcilePostfixChunk } from "./postfix-reconciler";

const describeIntegration = integrationEnabled ? describe : describe.skip;
const RECOVERY_REGION = "dz23-recovery-fixture";

function reply(socket: Socket, message: string) {
  socket.write(`${message}\r\n`);
}

async function listen(server: Server) {
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  );
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("SMTP fixture did not bind");
  return address.port;
}

function makeMtaFixture(onAccepted: (messageId: string) => void) {
  return createServer((socket) => {
    let buffer = "";
    let dataMode = false;
    let message = "";
    const recipients: string[] = [];

    reply(socket, "220 dz23-recovery-mta ESMTP");
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");

      if (dataMode) {
        const end = buffer.match(/(?:\r\n|\n)\.(?:\r\n|\n)/);
        if (!end || end.index === undefined) return;
        message += buffer.slice(0, end.index);
        buffer = buffer.slice(end.index + end[0].length);
        dataMode = false;
        const messageId = message.match(/^Message-ID:\s*(\S+)/im)?.[1];
        if (!messageId || recipients.length === 0) {
          reply(socket, "550 5.6.0 missing message metadata");
          return;
        }
        onAccepted(messageId);
        reply(socket, "250 2.0.0 queued");
      }

      const lines = buffer.split("\r\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const command = line.toUpperCase();
        if (command.startsWith("EHLO") || command.startsWith("HELO")) {
          socket.write("250-dz23-recovery-mta\r\n250 8BITMIME\r\n");
        } else if (command.startsWith("MAIL FROM")) {
          reply(socket, "250 2.1.0 accepted");
        } else if (command.startsWith("RCPT TO")) {
          const address = line.match(/<([^>]+)>/)?.[1];
          if (address) recipients.push(address.toLowerCase());
          reply(socket, "250 2.1.5 accepted");
        } else if (command === "DATA") {
          dataMode = true;
          message = "";
          reply(socket, "354 3.0.0 send message");
        } else if (command === "QUIT") {
          reply(socket, "221 2.0.0 closing");
          socket.end();
        }
      }
    });
  });
}

async function waitFor<T>(read: () => Promise<T>, done: (value: T) => boolean) {
  // The full integration suite may spend several seconds recreating the
  // worker and reopening SMTP after the deliberate Valkey outage. Keep the
  // assertion bounded, but do not turn fixture scheduling into a false fail.
  // Recovery can share the integration worker with other durable-queue
  // fixtures. Keep the wait bounded, but allow the worker to reconnect and
  // replay the Postgres intent after the deliberate Valkey outage.
  for (let attempt = 0; attempt < 600; attempt += 1) {
    const value = await read();
    if (done(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Timed out waiting for durable SMTP recovery");
}

function redisHostPort() {
  const url = new URL(env.REDIS_URL);
  return Number(url.port || 6379);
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
  const containerId = result.stdout.trim().split(/\s+/)[0];
  if (!containerId) {
    throw new Error(`No running Redis container publishes port ${port}`);
  }
  return containerId;
}

function dockerContainer(action: "stop" | "start", containerId: string) {
  const result = spawnSync("docker", [action, containerId], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.status !== 0) {
    throw new Error(
      `docker ${action} ${containerId} failed: ${result.stderr || result.status}`,
    );
  }
}

describeIntegration("durable outbox recovery through the MTA", () => {
  let mta: Server;
  let mtaPort: number;
  const previous = {
    transport: env.DZ23_MAIL_TRANSPORT,
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    ignoreTls: env.SMTP_IGNORE_TLS,
  };

  beforeEach(async () => {
    await resetDatabase();
    await resetRedis();
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => mta?.close(() => resolve()));
    const workers = (
      EmailQueueService as unknown as {
        transactionalWorker: Map<string, { close: () => Promise<void> }>;
      }
    ).transactionalWorker;
    await workers.get(RECOVERY_REGION)?.close();
    (env as unknown as Record<string, unknown>).DZ23_MAIL_TRANSPORT =
      previous.transport;
    (env as unknown as Record<string, unknown>).SMTP_HOST = previous.host;
    (env as unknown as Record<string, unknown>).SMTP_PORT = previous.port;
    (env as unknown as Record<string, unknown>).SMTP_SECURE = previous.secure;
    (env as unknown as Record<string, unknown>).SMTP_IGNORE_TLS =
      previous.ignoreTls;
    await closeIntegrationConnections();
  });

  it("recovers after Valkey loss, submits to SMTP, and reconciles the Postfix queue-id", async () => {
    let acceptedMessageId: string | undefined;
    let acceptedCount = 0;
    mta = makeMtaFixture((messageId) => {
      acceptedMessageId = messageId;
      acceptedCount += 1;
    });
    mtaPort = await listen(mta);

    const mutableEnv = env as unknown as Record<string, unknown>;
    mutableEnv.DZ23_MAIL_TRANSPORT = "smtp";
    mutableEnv.SMTP_HOST = "127.0.0.1";
    mutableEnv.SMTP_PORT = mtaPort;
    mutableEnv.SMTP_SECURE = false;
    mutableEnv.SMTP_IGNORE_TLS = true;

    const team = await createTeam({
      name: "Durable MTA recovery fixture",
      plan: "BASIC",
      freePlanAllowed: true,
    });
    const domain = await db.domain.create({
      data: {
        name: "recovery.example.test",
        teamId: team.id,
        status: DomainStatus.SUCCESS,
        publicKey: "recovery-public-key",
        region: RECOVERY_REGION,
      },
    });
    const email = await db.email.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        from: "sender@recovery.example.test",
        to: ["recipient@recovery.example.test"],
        subject: "durable MTA recovery",
        text: "durable recovery payload",
      },
    });
    await stageMailOutbox(db, {
      emailId: email.id,
      teamId: team.id,
      region: RECOVERY_REGION,
      transactional: true,
      content: { text: "durable recovery payload" },
    });

    expect(await db.mailOutbox.count({ where: { emailId: email.id } })).toBe(1);

    // Start the actual BullMQ worker, then terminate that worker after the
    // durable lease is acquired and before SMTP submission. The same
    // execution also removes the cache below, so recovery must come from
    // Postgres rather than from BullMQ/Valkey. This is a real Worker
    // lifecycle interruption; the test does not kill an unrelated process.
    EmailQueueService.initializeQueue(RECOVERY_REGION, 1, 100);
    await markMailOutboxEnqueued(db, email.id);
    await markMailOutboxProcessing(db, email.id);
    const worker = (
      EmailQueueService as unknown as {
        transactionalWorker: Map<
          string,
          { close: (force?: boolean) => Promise<void> }
        >;
      }
    ).transactionalWorker.get(RECOVERY_REGION);
    expect(worker).toBeDefined();
    await worker!.close(true);

    // The database remains authoritative while the cache is unavailable.
    const redisContainer = runningRedisContainer(redisHostPort());
    dockerContainer("stop", redisContainer);
    try {
      const recovered = await claimRecoverableMailOutbox(db, {
        now: new Date(Date.now() + 121_000),
        leaseMs: 120_000,
      });
      expect(recovered.map((row) => row.emailId)).toContain(email.id);
      await expect(
        db.mailOutbox.findUniqueOrThrow({ where: { emailId: email.id } }),
      ).resolves.toMatchObject({
        status: "DISPATCHING",
      });
    } finally {
      dockerContainer("start", redisContainer);
    }

    // Recreate the consumer after the cache restart. queueEmail remains
    // durable and idempotent for this email, so the recovered attempt is the
    // only submission expected at the SMTP fixture.
    const queues = EmailQueueService as unknown as {
      transactionalQueue: Map<string, { close: () => Promise<void> }>;
      transactionalWorker: Map<string, unknown>;
    };
    await queues.transactionalQueue.get(RECOVERY_REGION)?.close();
    queues.transactionalQueue.delete(RECOVERY_REGION);
    queues.transactionalWorker.delete(RECOVERY_REGION);
    EmailQueueService.initializeQueue(RECOVERY_REGION, 1, 100);
    await EmailQueueService.queueEmail(
      email.id,
      team.id,
      RECOVERY_REGION,
      true,
      undefined,
      undefined,
      { text: "durable recovery payload" },
    );

    const completed = await waitFor(
      () => db.mailOutbox.findUniqueOrThrow({ where: { emailId: email.id } }),
      (row) => row.status === "COMPLETED",
    );
    expect(completed.attempts).toBe(2);
    expect(acceptedCount).toBe(1);
    expect(acceptedMessageId).toEqual(expect.any(String));
    expect(await db.mailOutbox.count({ where: { emailId: email.id } })).toBe(1);

    const deliveries = await db.deliveryRecipient.findMany({
      where: { emailId: email.id },
    });
    expect(deliveries).toHaveLength(1);
    const delivery = deliveries[0]!;
    const queueId = "RECOVERYQ1";
    const reconciliation = await reconcilePostfixChunk(
      db,
      [
        `postfix/cleanup[1]: ${queueId}: message-id=${acceptedMessageId}`,
        `postfix/smtp[1]: ${queueId}: to=<recipient@recovery.example.test>, status=sent (250 2.0.0 queued)`,
      ],
      { attempt: 1 },
    );
    expect(reconciliation.deliveryRows).toBe(1);
    await expect(
      db.deliveryRecipient.findUniqueOrThrow({ where: { id: delivery.id } }),
    ).resolves.toMatchObject({
      queueId,
      status: "ACCEPTED",
      transportMessageId: acceptedMessageId,
    });

    // Replaying the same MTA chunk must update the existing delivery rather
    // than create a second recipient row.
    await reconcilePostfixChunk(
      db,
      [
        `postfix/cleanup[1]: ${queueId}: message-id=${acceptedMessageId}`,
        `postfix/smtp[1]: ${queueId}: to=<recipient@recovery.example.test>, status=sent (250 2.0.0 queued)`,
      ],
      { attempt: 1 },
    );
    expect(
      await db.deliveryRecipient.count({ where: { emailId: email.id } }),
    ).toBe(1);
  }, 90_000);
});
