import { createServer, type Server, type Socket } from "node:net";
import {
  createServer as createHttpServer,
  type Server as HttpServer,
} from "node:http";
import nodemailer from "nodemailer";
import { DomainStatus } from "@prisma/client";
import { format } from "date-fns";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const { mockAppendStalwartSentMessage } = vi.hoisted(() => ({
  mockAppendStalwartSentMessage: vi.fn(),
}));

vi.mock("~/server/mail/stalwart-message-sending", () => ({
  appendStalwartSentMessage: mockAppendStalwartSentMessage,
}));

import { app } from "~/server/public-api";
import { createCallerFactory } from "~/server/api/trpc";
import { mailboxRouter } from "~/server/api/routers/mailbox";
import { db } from "~/server/db";
import { env } from "~/env";
import { addApiKey } from "~/server/service/api-service";
import { reconcilePostfixChunk } from "~/server/mail/postfix-reconciler";
import {
  attachUserToTeam,
  createTeam,
  createUser,
} from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
  resetRedis,
} from "~/test/integration/helpers";

// Every case owns the same Postgres/Valkey database and SMTP fixtures. Vitest
// can schedule tests from one suite concurrently even with a single worker;
// serialize this suite so one beforeEach cannot truncate another case while
// its queue job is still in flight.
const describeIntegration = integrationEnabled
  ? describe.sequential
  : describe.skip;

type SmtpEvent =
  | { kind: "COMMAND"; command: string }
  | { kind: "DATA"; messageId: string | null; recipients: string[] };

function listen(server: Server | HttpServer, port = 0) {
  return new Promise<number>((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string")
        throw new Error("fixture did not bind");
      resolve(address.port);
    });
  });
}

function reply(socket: Socket, value: string) {
  socket.write(`${value}\r\n`);
}

function makeMtaFixture(events: SmtpEvent[]) {
  let connectionNumber = 0;
  const server = createServer((socket) => {
    const queueId = `C04Q${++connectionNumber}`;
    let buffer = "";
    let inData = false;
    let message = "";
    let recipients: string[] = [];

    reply(socket, "220 c04-mta ESMTP");
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      if (inData) {
        const end = buffer.match(/(?:\r\n|\n)\.(?:\r\n|\n)/);
        if (!end || end.index === undefined) {
          message += buffer;
          buffer = "";
          return;
        }
        message += buffer.slice(0, end.index);
        buffer = buffer.slice(end.index + end[0].length);
        inData = false;
        events.push({
          kind: "DATA",
          messageId: message.match(/^Message-ID:\s*(\S+)/im)?.[1] ?? null,
          recipients,
        });
        reply(socket, "250 2.0.0 queued");
      }

      const lines = buffer.split("\r\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const command = line.toUpperCase();
        events.push({ kind: "COMMAND", command: line });
        if (command.startsWith("EHLO") || command.startsWith("HELO")) {
          socket.write("250-c04-mta\r\n250 8BITMIME\r\n");
        } else if (command.startsWith("MAIL FROM")) {
          reply(socket, "250 2.1.0 accepted");
        } else if (command.startsWith("RCPT TO")) {
          const address = line.match(/<([^>]+)>/)?.[1];
          if (address) recipients.push(address.toLowerCase());
          reply(socket, "250 2.1.5 accepted");
        } else if (command === "DATA") {
          inData = true;
          message = `X-DZ23-Queue-ID: ${queueId}\r\n`;
          reply(socket, "354 3.0.0 send message");
        } else if (command === "QUIT") {
          reply(socket, "221 2.0.0 closing");
          socket.end();
        } else if (command === "RSET" || command === "NOOP") {
          reply(socket, "250 2.0.0 ok");
        }
      }
    });
  });
  return server;
}

function makeSubmissionFixture(
  apiKey: () => string,
  baseUrl: () => string,
  events: SmtpEvent[],
) {
  const server = createServer((socket) => {
    let buffer = "";
    let inData = false;
    let message = "";
    let recipients: string[] = [];
    let authenticated = false;

    reply(socket, "220 c04-submission ESMTP");
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      if (inData) {
        const end = buffer.match(/(?:\r\n|\n)\.(?:\r\n|\n)/);
        if (!end || end.index === undefined) return;
        message += buffer.slice(0, end.index);
        buffer = buffer.slice(end.index + end[0].length);
        inData = false;
        if (!authenticated)
          return reply(socket, "530 5.7.0 authentication required");
        events.push({
          kind: "DATA",
          messageId: message.match(/^Message-ID:\s*(\S+)/im)?.[1] ?? null,
          recipients,
        });
        void fetch(`${baseUrl()}/api/v1/emails`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey()}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            to: recipients,
            from: message.match(/^From:\s*(.+)$/im)?.[1]?.trim(),
            subject: message.match(/^Subject:\s*(.+)$/im)?.[1]?.trim(),
            text: message
              .split(/\r?\n\r?\n/)[1]
              ?.replace(/^X-DZ23-Queue-ID:.*\r?\n/, "")
              .trim(),
          }),
        })
          .then(async (response) => {
            if (!response.ok) {
              reply(socket, `550 5.3.0 API rejected ${response.status}`);
              return;
            }
            await response.arrayBuffer();
            reply(socket, "250 2.0.0 accepted");
          })
          .catch(() => reply(socket, "451 4.3.0 API unavailable"));
        return;
      }

      const lines = buffer.split("\r\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const command = line.toUpperCase();
        events.push({ kind: "COMMAND", command: line });
        if (command.startsWith("EHLO") || command.startsWith("HELO")) {
          socket.write(
            "250-c04-submission\r\n250-AUTH PLAIN\r\n250 8BITMIME\r\n",
          );
        } else if (command.startsWith("AUTH PLAIN")) {
          const encoded = line.slice("AUTH PLAIN".length).trim();
          const decoded = Buffer.from(encoded, "base64").toString("utf8");
          authenticated = decoded.split("\0")[2] === apiKey();
          reply(
            socket,
            authenticated
              ? "235 2.7.0 authenticated"
              : "535 5.7.8 invalid credentials",
          );
        } else if (command.startsWith("MAIL FROM")) {
          reply(
            socket,
            authenticated
              ? "250 2.1.0 accepted"
              : "530 5.7.0 authentication required",
          );
        } else if (command.startsWith("RCPT TO")) {
          const address = line.match(/<([^>]+)>/)?.[1];
          if (address) recipients.push(address);
          reply(socket, "250 2.1.5 accepted");
        } else if (command === "DATA") {
          inData = true;
          reply(socket, "354 3.0.0 send message");
        } else if (command === "QUIT") {
          reply(socket, "221 2.0.0 closing");
          socket.end();
        }
      }
    });
  });
  return server;
}

describeIntegration("C04 SMTP/API/MTA convergence", () => {
  const createMailboxCaller = createCallerFactory(mailboxRouter);
  const events: SmtpEvent[] = [];
  let mta: Server;
  let submission: Server;
  let http: HttpServer;
  let teamId: number;
  let domainId: number;
  let apiKey: string;
  let mtaPort: number;
  let submissionPort: number;
  let httpPort = 0;
  let userId: number;
  let mailboxId: string;
  let draftId: string;

  beforeEach(async () => {
    await resetDatabase();
    await resetRedis();
    events.length = 0;

    const team = await createTeam({
      name: "C04 SMTP fixture",
      freePlanAllowed: true,
    });
    const user = await createUser({ email: "c04-webmail@example.test" });
    await attachUserToTeam(user.id, team.id);
    userId = user.id;
    teamId = team.id;
    const domain = await db.domain.create({
      data: {
        name: "example.test",
        teamId,
        status: DomainStatus.SUCCESS,
        publicKey: "c04-e2e-public-key",
        region: "us-east-1",
      },
    });
    domainId = domain.id;

    const mailbox = await db.mailbox.create({
      data: {
        teamId,
        address: "sender@example.test",
        storeAccountId: "c04-webmail-account",
        storeCredentialCiphertext: "c04-webmail-credential",
      },
    });
    mailboxId = mailbox.id;
    const draft = await db.mailboxMessage.create({
      data: {
        mailboxId,
        teamId,
        messageId: "c04-webmail-draft",
        threadId: "c04-webmail-thread",
        folder: "DRAFTS",
        from: mailbox.address,
        to: ["recipient@example.test"],
        cc: [],
        bcc: [],
        subject: "C04 webmail to MTA",
        text: "C04 webmail end to end",
      },
    });
    draftId = draft.id;
    apiKey = await addApiKey({
      name: "C04 SMTP key",
      permission: "SENDING",
      teamId,
      domainId: domain.id,
    });

    mta = makeMtaFixture(events);
    // Let the OS allocate the fixture port. A fixed port can be held briefly
    // by a previous worker when the full integration suite tears down, which
    // makes the SMTP convergence scenario fail before the MTA accepts DATA.
    mtaPort = await listen(mta);
    submission = makeSubmissionFixture(
      () => apiKey,
      () => `http://127.0.0.1:${httpPort}`,
      events,
    );
    submissionPort = await listen(submission);
    http = createHttpServer(async (request, response) => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const result = await app.fetch(
        new Request(`http://localhost${request.url}`, {
          method: request.method,
          headers: request.headers as HeadersInit,
          body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
        }),
      );
      response.writeHead(
        result.status,
        Object.fromEntries(result.headers.entries()),
      );
      response.end(Buffer.from(await result.arrayBuffer()));
    });
    httpPort = await listen(http);

    const mutableEnv = env as unknown as Record<string, unknown>;
    mutableEnv.DZ23_MAIL_TRANSPORT = "smtp";
    mutableEnv.SMTP_HOST = "127.0.0.1";
    mutableEnv.SMTP_PORT = mtaPort;
    mutableEnv.SMTP_SECURE = false;
    mutableEnv.SMTP_IGNORE_TLS = true;
    mockAppendStalwartSentMessage.mockResolvedValue({
      emailId: "c04-store-email-1",
    });
  });

  afterAll(async () => {
    await closeIntegrationConnections();
  });

  afterEach(async () => {
    await Promise.all(
      [mta, submission, http].map(
        (server) =>
          new Promise<void>((resolve) => server?.close(() => resolve())),
      ),
    );
  });

  it("records submission, API acceptance, durable outbox and MTA queue-id", async () => {
    // This is the positive transport/convergence scenario. Keep it independent
    // from the FREE plan's shared 100-message daily cap so a worker from
    // another integration fixture cannot make the acceptance assertion flaky.
    await db.team.update({
      where: { id: teamId },
      data: { plan: "BASIC", dailyEmailLimit: 100_000 },
    });

    const transport = nodemailer.createTransport({
      host: "127.0.0.1",
      port: submissionPort,
      secure: false,
      auth: { user: "dz23", pass: apiKey },
      ignoreTLS: true,
    });
    await transport.sendMail({
      from: "sender@example.test",
      to: "recipient@example.test",
      subject: "C04 integrated transcript",
      text: "C04 end to end",
    });
    transport.close();

    let email = null;
    for (let attempt = 0; attempt < 120; attempt += 1) {
      email = await db.email.findFirst({
        where: { teamId },
        include: { mailOutbox: true },
      });
      if (email?.mailOutbox?.status === "COMPLETED") break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect(
      email?.mailOutbox?.status,
      JSON.stringify({
        latestStatus: email?.latestStatus,
        outboxStatus: email?.mailOutbox?.status,
        lastError: email?.mailOutbox?.lastError,
        events,
      }),
    ).toBe("COMPLETED");
    expect(
      events.some(
        (event) =>
          event.kind === "DATA" &&
          event.recipients.includes("recipient@example.test"),
      ),
    ).toBe(true);

    const delivery = await db.deliveryRecipient.findFirstOrThrow({
      where: { emailId: email!.id },
    });
    const mtaEvent = events.find(
      (event): event is Extract<SmtpEvent, { kind: "DATA" }> =>
        event.kind === "DATA",
    );
    expect(mtaEvent?.messageId).toEqual(expect.any(String));
    const queueId = "C04Q1";
    const reconciliation = await reconcilePostfixChunk(
      db,
      [
        `postfix/qmgr[1]: ${queueId}: message-id=${delivery.transportMessageId}`,
        `postfix/smtp[1]: ${queueId}: to=<recipient@example.test>, status=sent (250 2.0.0 queued)`,
      ],
      { attempt: 1 },
    );
    expect(reconciliation.deliveryRows).toBe(1);
    expect(
      await db.deliveryRecipient.findUniqueOrThrow({
        where: { id: delivery.id },
      }),
    ).toMatchObject({
      queueId,
      status: "ACCEPTED",
    });
  });

  it("carries an authenticated webmail draft through quota, outbox, MTA and reconciliation", async () => {
    await db.team.update({
      where: { id: teamId },
      data: { plan: "BASIC", dailyEmailLimit: 100 },
    });
    const caller = createMailboxCaller({
      db,
      headers: new Headers(),
      session: {
        user: {
          id: userId,
          email: "c04-webmail@example.test",
          isWaitlisted: false,
          isAdmin: false,
          isBetaUser: true,
        },
      },
    } as any);

    const sent = await caller.sendDraft({ mailboxId, messageId: draftId });
    expect(sent.folder).toBe("SENT");
    expect(mockAppendStalwartSentMessage).toHaveBeenCalledTimes(1);

    let email = await db.email.findFirst({
      where: { teamId, mailboxSendKey: `draft:${draftId}` },
      include: { mailOutbox: true, quotaReservation: true },
    });
    // Queue startup can be slower when the full suite has just rotated its
    // workers. Keep the assertion strict, but give the durable outbox enough
    // time to reach the owned MTA instead of treating startup latency as a
    // delivery failure.
    for (let attempt = 0; attempt < 120; attempt += 1) {
      if (
        email?.mailOutbox?.status === "COMPLETED" &&
        email.latestStatus === "SENT"
      ) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
      email = await db.email.findFirst({
        where: { teamId, mailboxSendKey: `draft:${draftId}` },
        include: { mailOutbox: true, quotaReservation: true },
      });
    }

    expect(email).toMatchObject({
      domainId,
      from: "sender@example.test",
      to: ["recipient@example.test"],
      latestStatus: "SENT",
      mailOutbox: { status: "COMPLETED" },
      quotaReservation: { status: "COMMITTED", units: 1 },
    });
    expect(
      events.some(
        (event) =>
          event.kind === "DATA" &&
          event.recipients.includes("recipient@example.test"),
      ),
    ).toBe(true);

    const delivery = await db.deliveryRecipient.findFirstOrThrow({
      where: { emailId: email!.id },
    });
    const queueId = "C04Q1";
    const reconciliation = await reconcilePostfixChunk(
      db,
      [
        `postfix/qmgr[1]: ${queueId}: message-id=${delivery.transportMessageId}`,
        `postfix/smtp[1]: ${queueId}: to=<recipient@example.test>, status=sent (250 2.0.0 queued)`,
      ],
      { attempt: 1 },
    );
    expect(reconciliation.deliveryRows).toBe(1);
    expect(
      await db.deliveryRecipient.findUniqueOrThrow({
        where: { id: delivery.id },
      }),
    ).toMatchObject({
      queueId,
      status: "ACCEPTED",
    });
    await expect(
      db.emailQuotaReservation.findUniqueOrThrow({
        where: { emailId: email!.id },
      }),
    ).resolves.toMatchObject({
      status: "SETTLED",
      units: 1,
    });

    console.log(
      `c04_webmail_mta email=${email!.id} outbox=${email!.mailOutbox?.status} quota=SETTLED queue_id=${queueId} delivery=ACCEPTED`,
    );
  });

  it("returns the same unverified-sender decision through API and SMTP", async () => {
    const payload = {
      to: ["recipient@example.test"],
      from: "spoof@unverified.test",
      subject: "C04 sender policy parity",
      text: "sender policy parity",
    };
    const apiResponse = await fetch(
      `http://127.0.0.1:${httpPort}/api/v1/emails`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      },
    );
    expect(apiResponse.ok).toBe(false);
    expect(apiResponse.status).toBeGreaterThanOrEqual(400);
    await apiResponse.arrayBuffer();

    const transport = nodemailer.createTransport({
      host: "127.0.0.1",
      port: submissionPort,
      secure: false,
      auth: { user: "dz23", pass: apiKey },
      ignoreTLS: true,
    });
    await expect(transport.sendMail(payload)).rejects.toThrow(
      /550|API rejected/,
    );
    transport.close();
  });

  it("applies the same daily quota outcome to API and SMTP", async () => {
    const today = format(new Date(), "yyyy-MM-dd");
    await db.dailyEmailUsage.create({
      data: {
        teamId,
        domainId,
        date: today,
        type: "TRANSACTIONAL",
        sent: 100,
      },
    });

    const payload = {
      to: ["recipient@example.test"],
      from: "sender@example.test",
      subject: "C04 quota policy parity",
      text: "quota policy parity",
    };
    const apiResponse = await fetch(
      `http://127.0.0.1:${httpPort}/api/v1/emails`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      },
    );
    expect(apiResponse.ok).toBe(true);
    await apiResponse.arrayBuffer();

    const transport = nodemailer.createTransport({
      host: "127.0.0.1",
      port: submissionPort,
      secure: false,
      auth: { user: "dz23", pass: apiKey },
      ignoreTLS: true,
    });
    await transport.sendMail(payload);
    transport.close();

    let emails = await db.email.findMany({
      where: { teamId },
      orderBy: { createdAt: "asc" },
    });
    for (let attempt = 0; attempt < 40; attempt += 1) {
      if (
        emails.length === 2 &&
        emails.every((email) => email.latestStatus === "FAILED")
      )
        break;
      await new Promise((resolve) => setTimeout(resolve, 100));
      emails = await db.email.findMany({
        where: { teamId },
        orderBy: { createdAt: "asc" },
      });
    }
    expect(emails).toHaveLength(2);
    expect(emails.map((email) => email.latestStatus)).toEqual([
      "FAILED",
      "FAILED",
    ]);
    const eventsForQuota = await db.emailEvent.findMany({
      where: {
        emailId: { in: emails.map((email) => email.id) },
        status: "FAILED",
      },
    });
    expect(eventsForQuota).toHaveLength(2);
    expect(
      eventsForQuota.every((event) =>
        JSON.stringify(event.data).includes("EMAIL_DAILY_LIMIT_REACHED"),
      ),
    ).toBe(true);
  });

  it("applies the same daily quota outcome to an authenticated webmail draft", async () => {
    await db.team.update({
      where: { id: teamId },
      data: { plan: "BASIC", dailyEmailLimit: 100 },
    });
    const today = format(new Date(), "yyyy-MM-dd");
    await db.dailyEmailUsage.create({
      data: {
        teamId,
        domainId,
        date: today,
        type: "TRANSACTIONAL",
        sent: 100,
      },
    });

    const caller = createMailboxCaller({
      db,
      headers: new Headers(),
      session: {
        user: {
          id: userId,
          email: "c04-webmail@example.test",
          isWaitlisted: false,
          isAdmin: false,
          isBetaUser: true,
        },
      },
    } as any);

    const sent = await caller.sendDraft({ mailboxId, messageId: draftId });
    expect(sent.folder).toBe("SENT");

    let email = await db.email.findFirst({
      where: { teamId, mailboxSendKey: `draft:${draftId}` },
    });
    for (let attempt = 0; attempt < 120; attempt += 1) {
      if (email?.latestStatus === "FAILED") break;
      await new Promise((resolve) => setTimeout(resolve, 100));
      email = await db.email.findFirst({
        where: { teamId, mailboxSendKey: `draft:${draftId}` },
      });
    }

    expect(email?.latestStatus).toBe("FAILED");
    expect(
      events.some(
        (event) =>
          event.kind === "DATA" &&
          event.recipients.includes("recipient@example.test"),
      ),
    ).toBe(false);
    const failedEvent = await db.emailEvent.findFirstOrThrow({
      where: { emailId: email!.id, status: "FAILED" },
    });
    expect(JSON.stringify(failedEvent.data)).toContain(
      "EMAIL_DAILY_LIMIT_REACHED",
    );
  });
});
