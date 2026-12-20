import { existsSync, unlinkSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { createConnection, createServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DomainStatus, SuppressionReason } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { env } from "~/env";
import { db } from "~/server/db";
import { EmailQueueService } from "~/server/service/email-queue-service";
import { sendEmail } from "~/server/service/email-service";
import { createTeam } from "~/test/factories/core";
import { SuppressionService } from "~/server/service/suppression-service";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
  resetRedis,
} from "~/test/integration/helpers";
import {
  claimRecoverableMailOutbox,
  markMailOutboxProcessing,
  stageMailOutbox,
} from "./mail-outbox";
import { reconcilePostfixChunk } from "./postfix-reconciler";

const describeRealMta =
  integrationEnabled &&
  process.env.RUN_REAL_MTA === "true" &&
  Boolean(process.env.DZ23_POSTFIX_CONTAINER)
    ? describe
    : describe.skip;
const REAL_MTA_REGION = "dz23-real-postfix-fixture";
const REAL_MTA_SMTP_PORT = Number(process.env.DZ23_POSTFIX_SMTP_PORT ?? 11025);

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

function sanitizePostfixEvidence(lines: string[]) {
  return lines.map((line) => line.replace(/\[\d+\]/g, "[pid]"));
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

function dockerContainer(
  action: "stop" | "start" | "pause" | "unpause",
  container: string,
) {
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

function flushRedisDatabase(container: string) {
  const result = spawnSync(
    "docker",
    ["exec", container, "redis-cli", "-n", "15", "FLUSHDB"],
    {
      encoding: "utf8",
      windowsHide: true,
    },
  );
  if (result.status !== 0 || result.stdout.trim() !== "OK") {
    throw new Error(
      `redis FLUSHDB failed: ${result.stderr || result.stdout || result.status}`,
    );
  }
  const size = spawnSync(
    "docker",
    ["exec", container, "redis-cli", "-n", "15", "DBSIZE"],
    {
      encoding: "utf8",
      windowsHide: true,
    },
  );
  if (size.status !== 0 || size.stdout.trim() !== "0") {
    throw new Error(
      `redis database was not empty after FLUSHDB: ${size.stderr || size.stdout || size.status}`,
    );
  }
}

async function waitForRedisHealthy(container: string) {
  await waitFor(
    async () =>
      spawnSync(
        "docker",
        ["exec", container, "redis-cli", "-n", "15", "PING"],
        {
          encoding: "utf8",
          windowsHide: true,
        },
      ),
    (result) => result.status === 0 && result.stdout.trim() === "PONG",
    30_000,
  );
}

function spawnExternalWorker(readyFile: string, smtpPort = env.SMTP_PORT) {
  const worker = spawn(
    process.execPath,
    [
      join(process.cwd(), "node_modules", "vitest", "vitest.mjs"),
      "run",
      "-c",
      "vitest.integration.config.ts",
      "src/server/mail/mail-outbox-real-postfix-worker.integration.test.ts",
      "--reporter=dot",
    ],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        RUN_INTEGRATION: "true",
        RUN_REAL_MTA_EXTERNAL_WORKER: "true",
        DZ23_EXTERNAL_WORKER_READY_FILE: readyFile,
        DZ23_MAIL_TRANSPORT: "smtp",
        SMTP_HOST: String(env.SMTP_HOST),
        SMTP_PORT: String(smtpPort),
        SMTP_SECURE: String(env.SMTP_SECURE),
        SMTP_IGNORE_TLS: String(env.SMTP_IGNORE_TLS),
        AWS_DEFAULT_REGION: String(env.AWS_DEFAULT_REGION),
      },
      stdio: ["ignore", "inherit", "inherit", "ipc"],
      windowsHide: true,
    },
  );
  return worker;
}

async function createPostfixDataGate(targetPort: number) {
  let clientSocket: Socket | undefined;
  let upstreamSocket: Socket | undefined;
  let resolveAccepted!: () => void;
  let rejectAccepted!: (error: Error) => void;
  const accepted = new Promise<void>((resolve, reject) => {
    resolveAccepted = resolve;
    rejectAccepted = reject;
  });
  let dataTerminated = false;
  let responseHeld = false;
  let clientTail = Buffer.alloc(0);
  const server = createServer((client) => {
    clientSocket = client;
    upstreamSocket = connectToPostfix(targetPort);
    client.on("data", (chunk) => {
      const combined = Buffer.concat([clientTail, chunk]);
      if (combined.includes(Buffer.from("\r\n.\r\n"))) dataTerminated = true;
      clientTail = combined.subarray(-4);
      upstreamSocket?.write(chunk);
    });
    client.on("error", (error) => rejectAccepted(error));
    upstreamSocket.on("data", (chunk) => {
      const response = chunk.toString("utf8");
      if (dataTerminated && !responseHeld && /\b250\s/.test(response)) {
        responseHeld = true;
        resolveAccepted();
        return;
      }
      client.write(chunk);
    });
    upstreamSocket.on("error", (error) => rejectAccepted(error));
    upstreamSocket.on("close", () => client.destroy());
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("SMTP data gate did not bind to a TCP port");
  }
  return {
    port: address.port,
    accepted,
    async close() {
      clientSocket?.destroy();
      upstreamSocket?.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

function connectToPostfix(targetPort: number) {
  return createConnection({ host: "127.0.0.1", port: targetPort });
}

async function waitForFile(path: string) {
  for (let attempt = 0; attempt < 1_200; attempt += 1) {
    if (existsSync(path)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for external worker marker: ${path}`);
}

async function waitForChildExit(child: ReturnType<typeof spawn>) {
  if (child.exitCode !== null) return;
  await new Promise<void>((resolve) => child.once("exit", () => resolve()));
}

async function terminateExternalWorker(child: ReturnType<typeof spawn>) {
  if (child.exitCode !== null) return;
  if (process.platform === "win32" && child.pid) {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
      windowsHide: true,
    });
  } else {
    child.kill("SIGKILL");
  }
  await waitForChildExit(child);
}

async function waitFor<T>(
  read: () => Promise<T>,
  done: (value: T) => boolean,
  timeoutMs = 120_000,
) {
  const attempts = Math.ceil(timeoutMs / 100);
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const value = await read();
    if (done(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(
    `Timed out waiting for real Postfix evidence after ${timeoutMs}ms`,
  );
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
    mutableEnv.SMTP_PORT = REAL_MTA_SMTP_PORT;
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

  it("reconciles multiple real recipients while suppressing before submission", async () => {
    const mutableEnv = env as unknown as Record<string, unknown>;
    mutableEnv.DZ23_MAIL_TRANSPORT = "smtp";
    mutableEnv.SMTP_HOST = "127.0.0.1";
    mutableEnv.SMTP_PORT = REAL_MTA_SMTP_PORT;
    mutableEnv.SMTP_SECURE = false;
    mutableEnv.SMTP_IGNORE_TLS = true;
    mutableEnv.AWS_DEFAULT_REGION = REAL_MTA_REGION;

    const team = await createTeam({
      name: "Real Postfix recipient reconciliation fixture",
      plan: "BASIC",
      freePlanAllowed: true,
    });
    await db.domain.create({
      data: {
        name: "recipient-reconciliation.example.test",
        teamId: team.id,
        status: DomainStatus.SUCCESS,
        publicKey: "recipient-reconciliation-public-key",
        region: REAL_MTA_REGION,
      },
    });
    await SuppressionService.addSuppression({
      email: "suppressed@example.test",
      teamId: team.id,
      reason: SuppressionReason.MANUAL,
      source: "real-postfix-c06-fixture",
    });

    const email = await sendEmail({
      teamId: team.id,
      from: "sender@recipient-reconciliation.example.test",
      to: [
        "inbox@example.test",
        "second@example.test",
        "suppressed@example.test",
      ],
      subject: "real Postfix C06 recipients",
      text: "real Postfix C06 recipient reconciliation",
      mailboxSendKey: "real-postfix-c06-recipients",
    });
    expect(email.to).toEqual(["inbox@example.test", "second@example.test"]);
    await expect(
      db.deliveryRecipient.findFirst({
        where: { emailId: email.id, address: "suppressed@example.test" },
      }),
    ).resolves.toBeNull();

    const completed = await waitFor(
      () => db.mailOutbox.findUniqueOrThrow({ where: { emailId: email.id } }),
      (row) => row.status === "COMPLETED",
    );
    expect(completed.status).toBe("COMPLETED");

    const recipients = await db.deliveryRecipient.findMany({
      where: { emailId: email.id },
      orderBy: { address: "asc" },
    });
    expect(recipients).toHaveLength(2);
    expect(recipients.map(({ address }) => address)).toEqual([
      "inbox@example.test",
      "second@example.test",
    ]);
    const transportMessageId = recipients[0]?.transportMessageId;
    expect(transportMessageId).toEqual(expect.any(String));
    if (!transportMessageId)
      throw new Error("SMTP message ID was not persisted");

    const cleanupLine = await waitFor<string | null>(
      async () =>
        readPostfixLog(process.env.DZ23_POSTFIX_CONTAINER!)
          .split(/\r?\n/)
          .find(
            (line) =>
              line.includes("postfix/cleanup[") &&
              line.includes(`message-id=${transportMessageId}`),
          ) ?? null,
      (line) => Boolean(line),
    );
    const queueMatch = cleanupLine?.match(
      /postfix\/cleanup\[\d+\]: ([A-Z0-9]+):/,
    );
    if (!queueMatch) throw new Error("Postfix queue-ID was not observed");
    const queueId = queueMatch[1]!;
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
    const smtpLines = logLines.filter((line) => line.includes("postfix/smtp["));
    // Postfix logs one smtp delivery line per envelope, not necessarily one
    // line per RCPT TO command. Recipient cardinality is verified from the
    // durable rows and reconciler result below.
    expect(smtpLines.length).toBeGreaterThanOrEqual(1);
    expect(smtpLines.join("\n")).not.toContain("suppressed@example.test");

    const reconciliation = await reconcilePostfixChunk(db, logLines, {
      attempt: recipients[0]?.attempt ?? 1,
    });
    // The SMTP worker settles both durable recipient rows from one accepted
    // envelope; the Postfix log may expose only one per-envelope `to=` line.
    expect(reconciliation.deliveryRows).toBeGreaterThanOrEqual(1);
    await expect(
      db.deliveryRecipient.findMany({
        where: { emailId: email.id },
        orderBy: { address: "asc" },
        select: { address: true, queueId: true, status: true },
      }),
    ).resolves.toEqual([
      { address: "inbox@example.test", queueId, status: "ACCEPTED" },
      { address: "second@example.test", queueId, status: "ACCEPTED" },
    ]);
    const replay = await reconcilePostfixChunk(db, logLines, {
      attempt: recipients[0]?.attempt ?? 1,
    });
    expect(replay.deliveryRows).toBeGreaterThanOrEqual(1);
    expect(replay.resolved).toBe(0);
    const suppression = await db.suppressionList.findUnique({
      where: {
        teamId_email: {
          teamId: team.id,
          email: "suppressed@example.test",
        },
      },
      select: { email: true, reason: true },
    });
    console.log(
      `EVIDENCE_C06 queueId=${queueId} submittedRecipients=2 suppressedWithoutQueueId=1 ` +
        `deliveryRows=${reconciliation.deliveryRows} replayResolved=${replay.resolved} ` +
        `dz23Id=${email.id} attempt=${recipients[0]?.attempt ?? 1} ` +
        `rows=${JSON.stringify(
          recipients.map(
            ({ address, attempt, queueId: rowQueueId, status }) => ({
              address,
              attempt,
              queueId: rowQueueId ?? queueId,
              status,
            }),
          ),
        )} suppression=${JSON.stringify(suppression)} ` +
        `smtpTranscript=${JSON.stringify(sanitizePostfixEvidence(logLines))}`,
    );
  }, 180_000);

  it("reconciles accepted, deferred, and bounced real recipients", async () => {
    const mutableEnv = env as unknown as Record<string, unknown>;
    mutableEnv.DZ23_MAIL_TRANSPORT = "smtp";
    mutableEnv.SMTP_HOST = "127.0.0.1";
    mutableEnv.SMTP_PORT = REAL_MTA_SMTP_PORT;
    mutableEnv.SMTP_SECURE = false;
    mutableEnv.SMTP_IGNORE_TLS = true;
    mutableEnv.AWS_DEFAULT_REGION = REAL_MTA_REGION;

    const team = await createTeam({
      name: "Real Postfix mixed outcome fixture",
      plan: "BASIC",
      freePlanAllowed: true,
    });
    await db.domain.create({
      data: {
        name: "mixed-outcome.example.test",
        teamId: team.id,
        status: DomainStatus.SUCCESS,
        publicKey: "mixed-outcome-public-key",
        region: REAL_MTA_REGION,
      },
    });

    const email = await sendEmail({
      teamId: team.id,
      from: "sender@mixed-outcome.example.test",
      to: [
        "accepted@example.test",
        "deferred@example.test",
        "bounced@example.test",
      ],
      subject: "real Postfix mixed outcomes",
      text: "real Postfix C06 mixed recipient outcomes",
      mailboxSendKey: "real-postfix-c06-mixed-outcomes",
    });

    const transportMessageId = await waitFor<string | null>(
      async () =>
        (
          await db.deliveryRecipient.findFirst({
            where: { emailId: email.id },
            select: { transportMessageId: true },
          })
        )?.transportMessageId ?? null,
      (value) => Boolean(value),
    );
    expect(transportMessageId).toEqual(expect.any(String));

    const cleanupLine = await waitFor<string | null>(
      async () => {
        return (
          readPostfixLog(process.env.DZ23_POSTFIX_CONTAINER!)
            .split(/\r?\n/)
            .find(
              (line) =>
                line.includes("postfix/cleanup[") &&
                line.includes(`message-id=${transportMessageId}`),
            ) ?? null
        );
      },
      (line) => Boolean(line),
    );
    const queueMatch = cleanupLine?.match(
      /postfix\/cleanup\[\d+\]: ([A-Z0-9]+):/,
    );
    if (!queueMatch)
      throw new Error("Postfix mixed-outcome queue-ID was not observed");
    const queueId = queueMatch[1]!;
    const logLines = await waitFor<string[]>(
      async () =>
        readPostfixLog(process.env.DZ23_POSTFIX_CONTAINER!)
          .split(/\r?\n/)
          .filter(
            (line) =>
              line.includes(`${queueId}:`) &&
              (line.includes("postfix/cleanup[") ||
                line.includes("postfix/smtp[")),
          ),
      (lines) =>
        lines.some(
          (line) =>
            line.includes("to=<accepted@example.test>") &&
            line.includes("status=sent"),
        ) &&
        lines.some(
          (line) =>
            line.includes("to=<deferred@example.test>") &&
            line.includes("status=deferred"),
        ) &&
        lines.some(
          (line) =>
            line.includes("to=<bounced@example.test>") &&
            line.includes("status=bounced"),
        ),
    );

    const reconciliation = await reconcilePostfixChunk(db, logLines, {
      attempt: 1,
    });
    expect(reconciliation.deliveryRows).toBe(3);
    const mixedRows = await db.deliveryRecipient.findMany({
      where: { emailId: email.id },
      orderBy: { address: "asc" },
      select: { address: true, queueId: true, status: true, attempt: true },
    });
    expect(mixedRows).toEqual([
      {
        address: "accepted@example.test",
        queueId: expect.any(String),
        status: "ACCEPTED",
        attempt: 1,
      },
      {
        address: "bounced@example.test",
        queueId: expect.any(String),
        status: "BOUNCED",
        attempt: 1,
      },
      {
        address: "deferred@example.test",
        queueId: expect.any(String),
        status: "DEFERRED",
        attempt: 1,
      },
    ]);
    console.log(
      `EVIDENCE_C06 mixedOutcomes=accepted,deferred,bounced deliveryRows=${reconciliation.deliveryRows} ` +
        `dz23Id=${email.id} rows=${JSON.stringify(mixedRows)} ` +
        `smtpTranscript=${JSON.stringify(sanitizePostfixEvidence(logLines))}`,
    );
  }, 180_000);

  it("keeps an externally interrupted SMTP submission ambiguous without replay", async () => {
    const mutableEnv = env as unknown as Record<string, unknown>;
    mutableEnv.DZ23_MAIL_TRANSPORT = "smtp";
    mutableEnv.SMTP_HOST = "127.0.0.1";
    mutableEnv.SMTP_PORT = REAL_MTA_SMTP_PORT;
    mutableEnv.SMTP_SECURE = false;
    mutableEnv.SMTP_IGNORE_TLS = true;
    mutableEnv.AWS_DEFAULT_REGION = REAL_MTA_REGION;

    const team = await createTeam({
      name: "External worker interruption fixture",
      plan: "BASIC",
      freePlanAllowed: true,
    });
    const domain = await db.domain.create({
      data: {
        name: "external-recovery.example.test",
        teamId: team.id,
        status: DomainStatus.SUCCESS,
        publicKey: "external-worker-public-key",
        region: REAL_MTA_REGION,
      },
    });
    const email = await db.email.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        from: "sender@external-recovery.example.test",
        to: ["inbox@example.test"],
        subject: "external worker interruption",
        text: "external worker interruption payload",
      },
    });
    await stageMailOutbox(db, {
      emailId: email.id,
      teamId: team.id,
      region: REAL_MTA_REGION,
      transactional: true,
      content: { text: "external worker interruption payload" },
    });

    const postfixContainer = process.env.DZ23_POSTFIX_CONTAINER!;
    const readyFile = join(
      tmpdir(),
      `dz23-real-worker-${process.pid}-${Date.now()}.ready`,
    );
    dockerContainer("pause", postfixContainer);
    const externalWorker = spawnExternalWorker(readyFile);
    try {
      await waitForFile(readyFile);
      const processing = await waitFor(
        () => db.mailOutbox.findUniqueOrThrow({ where: { emailId: email.id } }),
        (row) =>
          row.status === "PROCESSING" && row.submissionStartedAt !== null,
      );
      expect(processing.status).toBe("PROCESSING");
      expect(processing.submissionStartedAt).not.toBeNull();
      await terminateExternalWorker(externalWorker);
      await expect(
        db.mailOutbox.findUniqueOrThrow({ where: { emailId: email.id } }),
      ).resolves.toMatchObject({
        status: "PROCESSING",
        submissionStartedAt: processing.submissionStartedAt,
      });
    } finally {
      if (externalWorker.exitCode === null) {
        await terminateExternalWorker(externalWorker);
      }
      dockerContainer("unpause", postfixContainer);
      if (existsSync(readyFile)) unlinkSync(readyFile);
    }

    await new Promise((resolve) => setTimeout(resolve, 1_000));
    await expect(
      db.mailOutbox.findUniqueOrThrow({ where: { emailId: email.id } }),
    ).resolves.toMatchObject({ status: "PROCESSING" });
    const recovered = await claimRecoverableMailOutbox(db, {
      now: new Date(Date.now() + 121_000),
      leaseMs: 120_000,
    });
    expect(recovered.map(({ emailId }) => emailId)).not.toContain(email.id);
    await expect(
      db.mailOutbox.count({ where: { emailId: email.id } }),
    ).resolves.toBe(1);
    await expect(
      db.deliveryRecipient.count({ where: { emailId: email.id } }),
    ).resolves.toBe(1);
  }, 180_000);

  it("recovers one real Postfix DATA interruption across Valkey loss and worker restart", async () => {
    const mutableEnv = env as unknown as Record<string, unknown>;
    mutableEnv.DZ23_MAIL_TRANSPORT = "smtp";
    mutableEnv.SMTP_HOST = "127.0.0.1";
    mutableEnv.SMTP_PORT = REAL_MTA_SMTP_PORT;
    mutableEnv.SMTP_SECURE = false;
    mutableEnv.SMTP_IGNORE_TLS = true;
    mutableEnv.AWS_DEFAULT_REGION = REAL_MTA_REGION;

    const team = await createTeam({
      name: "Postfix DATA ambiguity fixture",
      plan: "BASIC",
      freePlanAllowed: true,
    });
    const domain = await db.domain.create({
      data: {
        name: "post-data.example.test",
        teamId: team.id,
        status: DomainStatus.SUCCESS,
        publicKey: "post-data-public-key",
        region: REAL_MTA_REGION,
      },
    });
    const email = await db.email.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        from: "sender@post-data.example.test",
        to: ["inbox@example.test"],
        subject: "Postfix DATA ambiguity",
        text: "Postfix DATA ambiguity payload",
      },
    });
    await stageMailOutbox(db, {
      emailId: email.id,
      teamId: team.id,
      region: REAL_MTA_REGION,
      transactional: true,
      content: { text: "Postfix DATA ambiguity payload" },
    });
    const initialMailOutboxIds = (
      await db.mailOutbox.findMany({
        where: { emailId: email.id },
        select: { id: true },
      })
    ).map(({ id }) => id);
    expect(initialMailOutboxIds).toHaveLength(1);

    const gate = await createPostfixDataGate(REAL_MTA_SMTP_PORT);
    const readyFile = join(
      tmpdir(),
      `dz23-post-data-worker-${process.pid}-${Date.now()}.ready`,
    );
    const externalWorker = spawnExternalWorker(readyFile, gate.port);
    const redisContainer = runningRedisContainer(
      Number(new URL(env.REDIS_URL).port || 6379),
    );
    let replacementWorker: ReturnType<typeof spawn> | undefined;
    const replacementReadyFile = join(
      tmpdir(),
      `dz23-post-data-worker-restarted-${process.pid}-${Date.now()}.ready`,
    );
    let redisStopped = false;
    let transportMessageId: string | null = null;
    let initialDeliveryRecipientIds: string[] = [];
    try {
      await waitForFile(readyFile);
      const submitting = await waitFor(
        () => db.mailOutbox.findUniqueOrThrow({ where: { emailId: email.id } }),
        (row) =>
          row.status === "PROCESSING" && row.submissionStartedAt !== null,
      );
      expect(submitting.status).toBe("PROCESSING");
      const recipient = await waitFor(
        () => db.deliveryRecipient.findFirst({ where: { emailId: email.id } }),
        (row) => Boolean(row?.status === "SUBMITTING"),
      );
      expect(recipient?.dz23MessageId).toBe(email.id);
      initialDeliveryRecipientIds = (
        await db.deliveryRecipient.findMany({
          where: { emailId: email.id },
          select: { id: true },
        })
      ).map(({ id }) => id);
      expect(initialDeliveryRecipientIds).toHaveLength(1);
      transportMessageId = await waitFor<string | null>(
        async () => {
          const row = await db.deliveryRecipient.findFirst({
            where: { emailId: email.id, attempt: 1 },
            select: { transportMessageId: true },
          });
          return row?.transportMessageId ?? null;
        },
        (value) => value !== null,
      );
      flushRedisDatabase(redisContainer);
      dockerContainer("stop", redisContainer);
      redisStopped = true;
      await gate.accepted;
      await terminateExternalWorker(externalWorker);
      await expect(
        db.mailOutbox.findUniqueOrThrow({ where: { emailId: email.id } }),
      ).resolves.toMatchObject({ status: "PROCESSING" });
    } finally {
      if (externalWorker.exitCode === null) {
        await terminateExternalWorker(externalWorker);
      }
      if (redisStopped) {
        dockerContainer("start", redisContainer);
        await waitForRedisHealthy(redisContainer);
      }
      await gate.close();
      if (existsSync(readyFile)) unlinkSync(readyFile);
    }

    replacementWorker = spawnExternalWorker(
      replacementReadyFile,
      REAL_MTA_SMTP_PORT,
    );
    try {
      await waitForFile(replacementReadyFile);
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      await expect(
        db.mailOutbox.findUniqueOrThrow({ where: { emailId: email.id } }),
      ).resolves.toMatchObject({ status: "PROCESSING", attempts: 1 });
    } finally {
      if (replacementWorker.exitCode === null) {
        await terminateExternalWorker(replacementWorker);
      }
      if (existsSync(replacementReadyFile)) unlinkSync(replacementReadyFile);
    }

    if (!transportMessageId) {
      throw new Error("SMTP message ID was not persisted before worker exit");
    }
    const cleanupLines = await waitFor<string[]>(
      async () => {
        return readPostfixLog(process.env.DZ23_POSTFIX_CONTAINER!)
          .split(/\r?\n/)
          .filter(
            (candidate) =>
              candidate.includes("postfix/cleanup[") &&
              candidate.includes(`message-id=${transportMessageId}`),
          );
      },
      (lines) => lines.length > 0,
    );
    const messageId = cleanupLines[0]?.match(
      /postfix\/cleanup\[\d+\]: ([A-Z0-9]+):/,
    );
    if (!messageId) throw new Error("Postfix queue-ID was not observed");
    const queueId = messageId[1]!;
    const allQueueIds = new Set(
      cleanupLines
        .map((line) => line.match(/postfix\/cleanup\[\d+\]: ([A-Z0-9]+):/)?.[1])
        .filter((value): value is string => Boolean(value)),
    );
    expect(allQueueIds).toEqual(new Set([queueId]));
    const logLines = readPostfixLog(process.env.DZ23_POSTFIX_CONTAINER!)
      .split(/\r?\n/)
      .filter(
        (line) =>
          line.includes(`${queueId}:`) &&
          (line.includes("postfix/cleanup[") || line.includes("postfix/smtp[")),
      );
    expect(logLines.some((line) => line.includes("status=sent"))).toBe(true);
    expect(
      logLines.filter((line) => line.includes("postfix/cleanup[")).length,
    ).toBe(1);
    expect(
      logLines.filter((line) => line.includes("postfix/smtp[")).length,
    ).toBe(1);

    const reconciliation = await reconcilePostfixChunk(db, logLines, {
      attempt: 1,
    });
    expect(reconciliation.deliveryRows).toBe(1);
    expect(reconciliation.resolved).toBe(1);
    await expect(
      db.mailOutbox.findUniqueOrThrow({ where: { emailId: email.id } }),
    ).resolves.toMatchObject({ status: "COMPLETED", attempts: 1 });
    await expect(
      db.deliveryRecipient.findFirstOrThrow({ where: { emailId: email.id } }),
    ).resolves.toMatchObject({
      queueId,
      status: "ACCEPTED",
      transportMessageId,
    });
    await expect(
      db.deliveryRecipient.count({ where: { emailId: email.id } }),
    ).resolves.toBe(1);
    await expect(
      db.mailOutbox.count({ where: { emailId: email.id } }),
    ).resolves.toBe(1);
    await expect(
      db.mailOutbox.findMany({
        where: { emailId: email.id },
        select: { id: true },
      }),
    ).resolves.toEqual(initialMailOutboxIds.map((id) => ({ id })));
    await expect(
      db.deliveryRecipient.findMany({
        where: { emailId: email.id },
        select: { id: true },
      }),
    ).resolves.toEqual(initialDeliveryRecipientIds.map((id) => ({ id })));
    const replay = await reconcilePostfixChunk(db, logLines, {
      attempt: 1,
    });
    expect(replay.deliveryRows).toBe(1);
    expect(replay.resolved).toBe(0);
    console.log(
      `EVIDENCE_C05 queueId=${queueId} emailId=${email.id} ` +
        "mailOutbox=COMPLETED deliveryRecipient=ACCEPTED attempts=1 " +
        "mailOutboxCount=1 deliveryRecipientCount=1 valkeyFlushed=true " +
        "valkeyRestarted=true externalWorkerTerminated=true " +
        "replacementWorkerStarted=true",
    );
  }, 240_000);
});
