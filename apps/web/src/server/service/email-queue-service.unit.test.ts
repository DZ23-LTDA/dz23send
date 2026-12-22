import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Processor } from "bullmq";

const {
  mockDb,
  mockLogger,
  mockQueueAdd,
  mockQueueAddBulk,
  mockSendRawEmail,
  mockCheckEmailLimit,
  mockGetConfigurationSetName,
  mockWebhookEmit,
  workers,
} = vi.hoisted(() => ({
  mockDb: {
    sesSetting: { findMany: vi.fn() },
    email: { findUnique: vi.fn(), update: vi.fn() },
    emailEvent: { create: vi.fn() },
    domain: { findUnique: vi.fn() },
    contact: { findUnique: vi.fn() },
    deliveryRecipient: {
      createMany: vi.fn().mockResolvedValue({ count: 0 }),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    mailOutbox: {
      create: vi.fn().mockResolvedValue({}),
      findUnique: vi.fn().mockResolvedValue(undefined),
      update: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findMany: vi.fn().mockResolvedValue([]),
    },
    $transaction: vi.fn(async (callback: (tx: typeof mockDb) => unknown) =>
      callback(mockDb),
    ),
  },
  mockLogger: {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
  mockQueueAdd: vi.fn(),
  mockQueueAddBulk: vi.fn(async () => []),
  mockSendRawEmail: vi.fn(),
  mockCheckEmailLimit: vi.fn(),
  mockGetConfigurationSetName: vi.fn(
    async (clickTracking: boolean, openTracking: boolean) =>
      clickTracking
        ? openTracking
          ? "full"
          : "click"
        : openTracking
          ? "open"
          : "general",
  ),
  mockWebhookEmit: vi.fn(),
  workers: [] as Array<{
    name: string;
    processor: Processor;
    opts: any;
    handlers: Record<string, (...args: any[]) => void>;
  }>,
}));

vi.mock("bullmq", () => ({
  UnrecoverableError: class UnrecoverableError extends Error {},
  Queue: class {
    public name: string;
    public add = mockQueueAdd;
    public addBulk = mockQueueAddBulk;
    constructor(name: string) {
      this.name = name;
    }
  },
  Worker: class {
    public close = vi.fn(async () => undefined);
    private handlers: Record<string, (...args: any[]) => void> = {};
    public on(event: string, handler: (...args: any[]) => void) {
      this.handlers[event] = handler;
      return this;
    }
    constructor(name: string, processor: Processor, opts: any) {
      workers.push({ name, processor, opts, handlers: this.handlers });
    }
  },
}));

vi.mock("~/server/db", () => ({ db: mockDb }));
vi.mock("~/server/logger/log", () => ({ logger: mockLogger }));
vi.mock("~/server/redis", () => ({
  getRedis: () => ({}),
  BULL_PREFIX: "test",
}));
vi.mock("~/server/mail/owned-smtp", () => ({
  sendOwnedSmtpEmail: mockSendRawEmail,
}));
vi.mock("~/utils/ses-utils", () => ({
  getConfigurationSetName: mockGetConfigurationSetName,
}));
vi.mock("~/server/service/limit-service", () => ({
  LimitService: { checkEmailLimit: mockCheckEmailLimit },
}));
vi.mock("~/server/service/webhook-service", () => ({
  WebhookService: { emit: mockWebhookEmit },
}));
vi.mock("~/server/queue/bullmq-context", () => ({
  createWorkerHandler: (handler: any) => handler,
}));
vi.mock("~/env", () => ({
  env: { AWS_DEFAULT_REGION: "us-east-1", DZ23_MODULE_SEND_ENABLED: true },
}));

import { UnrecoverableError } from "bullmq";
import { env } from "~/env";
import { EmailQueueService, ThrottledSendError } from "./email-queue-service";

const email = {
  id: "email-1",
  teamId: 7,
  domainId: null,
  to: ["someone@example.com"],
  from: "Sender <sender@example.com>",
  subject: "Hello",
  html: "<p>Hello</p>",
  text: "Hello",
  replyTo: null,
  cc: [],
  bcc: [],
  attachments: null,
  headers: null,
  campaignId: null,
  contactId: null,
  inReplyToId: null,
};

// what the AWS SDK throws when SES refuses a send for the account send rate
const throttleError = Object.assign(
  new Error("Maximum sending rate exceeded."),
  { name: "TooManyRequestsException", $retryable: { throttling: true } },
);

// a transient server-side failure the SDK marks retryable
const transientError = Object.assign(new Error("Service Unavailable"), {
  name: "ServiceUnavailableException",
  $retryable: { errorType: "TRANSIENT" },
  $metadata: { httpStatusCode: 503 },
});

// a terminal failure: SES rejected the message
const terminalError = Object.assign(
  new Error("Email address is not verified."),
  { name: "MessageRejected", $metadata: { httpStatusCode: 400 } },
);

function resetQueues() {
  workers.length = 0;
  EmailQueueService.transactionalQueue.clear();
  EmailQueueService.marketingQueue.clear();
  (EmailQueueService as any).transactionalWorker.clear();
  (EmailQueueService as any).marketingWorker.clear();
  (EmailQueueService as any).initialized = false;
}

describe("EmailQueueService job options", () => {
  beforeEach(() => {
    resetQueues();
    mockDb.mailOutbox.updateMany.mockResolvedValue({ count: 1 });
    mockDb.deliveryRecipient.createMany.mockResolvedValue({ count: 0 });
    mockDb.deliveryRecipient.updateMany.mockResolvedValue({ count: 0 });
  });

  it("queues every email with retries and backoff", async () => {
    mockDb.sesSetting.findMany.mockResolvedValue([]);
    EmailQueueService.initializeQueue("us-east-1", 14, 100);

    await EmailQueueService.queueEmail("email-1", 7, "us-east-1", true);
    await EmailQueueService.queueBulk([
      {
        emailId: "email-2",
        teamId: 7,
        region: "us-east-1",
        transactional: false,
      },
    ]);

    const retryOptions = {
      attempts: 3,
      backoff: { type: "exponential", delay: 5_000, jitter: 0.5 },
    };
    expect(mockQueueAdd).toHaveBeenCalledWith(
      "email-1",
      expect.objectContaining({ emailId: "email-1" }),
      expect.objectContaining({ jobId: "email-1", ...retryOptions }),
    );
    expect(mockQueueAddBulk).toHaveBeenCalledWith([
      expect.objectContaining({
        opts: expect.objectContaining({ jobId: "email-2", ...retryOptions }),
      }),
    ]);
  });

  it("registers worker lifecycle and failure observability", () => {
    EmailQueueService.initializeQueue("us-east-1", 14, 100);

    expect(workers).toHaveLength(2);
    for (const worker of workers) {
      expect(Object.keys(worker.handlers).sort()).toEqual([
        "closed",
        "error",
        "failed",
        "ready",
        "stalled",
      ]);
      worker.handlers.error!(new Error("redis disconnected"));
      worker.handlers.failed!({ id: "job-1" }, new Error("send failed"));
      worker.handlers.stalled!("job-2");
    }

    expect(mockLogger.error).toHaveBeenCalledWith(
      expect.objectContaining({ queue: "us-east-1-transaction" }),
      expect.stringContaining("BullMQ worker error"),
    );
    expect(mockLogger.error).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: "job-1" }),
      expect.stringContaining("BullMQ job failed"),
    );
    expect(mockLogger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: "job-2" }),
      expect.stringContaining("BullMQ job stalled"),
    );
  });

  it("keeps the durable outbox pending when Redis enqueue fails", async () => {
    mockDb.sesSetting.findMany.mockResolvedValue([]);
    EmailQueueService.initializeQueue("us-east-1", 14, 100);
    mockQueueAdd.mockRejectedValueOnce(new Error("redis unavailable"));

    await expect(
      EmailQueueService.queueEmail("email-lost-redis", 7, "us-east-1", true),
    ).rejects.toThrow("redis unavailable");
    expect(mockDb.mailOutbox.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          emailId: "email-lost-redis",
          status: "PENDING",
        }),
      }),
    );
    expect(mockDb.mailOutbox.updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "ENQUEUED" }),
      }),
    );
  });

  it("surfaces bulk queue failures instead of resolving with pending rows", async () => {
    mockDb.sesSetting.findMany.mockResolvedValue([]);
    EmailQueueService.initializeQueue("us-east-1", 14, 100);
    mockQueueAddBulk.mockRejectedValueOnce(new Error("redis unavailable"));

    await expect(
      EmailQueueService.queueBulk([
        {
          emailId: "email-bulk-redis",
          teamId: 7,
          region: "us-east-1",
          transactional: true,
        },
      ]),
    ).rejects.toThrow("Failed to enqueue 1 bulk mail queue group(s)");
    expect(mockDb.mailOutbox.updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "ENQUEUED" }),
      }),
    );
  });

  it("surfaces a missing regional queue instead of silently skipping the group", async () => {
    mockDb.sesSetting.findMany.mockResolvedValue([]);
    EmailQueueService.initializeQueue("us-east-1", 14, 100);

    await expect(
      EmailQueueService.queueBulk([
        {
          emailId: "email-missing-region",
          teamId: 7,
          region: "eu-west-1",
          transactional: true,
        },
      ]),
    ).rejects.toThrow("Failed to enqueue 1 bulk mail queue group(s)");
    expect(mockDb.mailOutbox.updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "ENQUEUED" }),
      }),
    );
  });

  it("initializes a default owned SMTP queue when SES has no settings", async () => {
    const originalTransport = (env as { DZ23_MAIL_TRANSPORT?: string })
      .DZ23_MAIL_TRANSPORT;
    try {
      (env as { DZ23_MAIL_TRANSPORT?: string }).DZ23_MAIL_TRANSPORT = "smtp";
      mockDb.sesSetting.findMany.mockResolvedValue([]);
      await EmailQueueService.init();

      expect(EmailQueueService.transactionalQueue.has("us-east-1")).toBe(true);
      expect(EmailQueueService.marketingQueue.has("us-east-1")).toBe(true);
    } finally {
      (env as { DZ23_MAIL_TRANSPORT?: string }).DZ23_MAIL_TRANSPORT =
        originalTransport;
    }
  });

  it("ignores legacy SES rows in the owned SMTP production runtime", async () => {
    const originalNodeEnv = (env as { NODE_ENV?: string }).NODE_ENV;
    const originalTransport = (env as { DZ23_MAIL_TRANSPORT?: string })
      .DZ23_MAIL_TRANSPORT;
    try {
      (env as { NODE_ENV?: string }).NODE_ENV = "production";
      (env as { DZ23_MAIL_TRANSPORT?: string }).DZ23_MAIL_TRANSPORT = "smtp";
      mockDb.sesSetting.findMany.mockResolvedValue([
        { region: "eu-west-1", sesEmailRateLimit: 99, transactionalQuota: 9 },
      ]);

      await EmailQueueService.init();

      expect(mockDb.sesSetting.findMany).not.toHaveBeenCalled();
      expect(EmailQueueService.transactionalQueue.has("us-east-1")).toBe(true);
      expect(EmailQueueService.transactionalQueue.has("eu-west-1")).toBe(
        false,
      );
    } finally {
      (env as { NODE_ENV?: string }).NODE_ENV = originalNodeEnv;
      (env as { DZ23_MAIL_TRANSPORT?: string }).DZ23_MAIL_TRANSPORT =
        originalTransport;
    }
  });

  it("keeps new outbox rows pending while the SEND module is disabled", async () => {
    const originalEnabled = (env as { DZ23_MODULE_SEND_ENABLED?: boolean })
      .DZ23_MODULE_SEND_ENABLED;
    try {
      (env as { DZ23_MODULE_SEND_ENABLED?: boolean }).DZ23_MODULE_SEND_ENABLED =
        false;
      mockDb.sesSetting.findMany.mockResolvedValue([]);
      mockDb.mailOutbox.findMany.mockClear();
      await EmailQueueService.init();

      await EmailQueueService.queueEmail("email-paused", 7, "us-east-1", true);

      expect(mockQueueAdd).not.toHaveBeenCalled();
      expect(mockDb.mailOutbox.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            emailId: "email-paused",
            status: "PENDING",
          }),
        }),
      );
      expect((EmailQueueService as any).transactionalWorker.size).toBe(0);
      expect(mockDb.mailOutbox.findMany).not.toHaveBeenCalled();
    } finally {
      (env as { DZ23_MODULE_SEND_ENABLED?: boolean }).DZ23_MODULE_SEND_ENABLED =
        originalEnabled;
    }
  });

  it("keeps every bulk outbox row pending while the SEND module is disabled", async () => {
    const originalEnabled = (env as { DZ23_MODULE_SEND_ENABLED?: boolean })
      .DZ23_MODULE_SEND_ENABLED;
    try {
      (env as { DZ23_MODULE_SEND_ENABLED?: boolean }).DZ23_MODULE_SEND_ENABLED =
        false;
      mockDb.sesSetting.findMany.mockResolvedValue([]);
      mockQueueAddBulk.mockClear();
      mockDb.mailOutbox.create.mockClear();
      await EmailQueueService.init();

      await EmailQueueService.queueBulk([
        {
          emailId: "email-paused-transactional",
          teamId: 7,
          region: "us-east-1",
          transactional: true,
        },
        {
          emailId: "email-paused-marketing",
          teamId: 7,
          region: "eu-west-1",
          transactional: false,
        },
      ]);

      expect(mockQueueAddBulk).not.toHaveBeenCalled();
      expect(mockDb.mailOutbox.create).toHaveBeenCalledTimes(2);
      expect(mockDb.mailOutbox.create.mock.calls).toEqual(
        expect.arrayContaining([
          [
            expect.objectContaining({
              data: expect.objectContaining({ status: "PENDING" }),
            }),
          ],
          [
            expect.objectContaining({
              data: expect.objectContaining({ status: "PENDING" }),
            }),
          ],
        ]),
      );
    } finally {
      (env as { DZ23_MODULE_SEND_ENABLED?: boolean }).DZ23_MODULE_SEND_ENABLED =
        originalEnabled;
    }
  });
});

describe("EmailQueueService send retries", () => {
  beforeEach(() => {
    resetQueues();
    mockDb.mailOutbox.updateMany.mockResolvedValue({ count: 1 });
    mockDb.deliveryRecipient.createMany.mockResolvedValue({ count: 0 });
    mockDb.deliveryRecipient.updateMany.mockResolvedValue({ count: 0 });
    mockDb.email.findUnique.mockResolvedValue(email);
    mockCheckEmailLimit.mockResolvedValue({ isLimitReached: false });
    EmailQueueService.initializeQueue("us-east-1", 14, 100);
  });

  function process(job: {
    attemptsMade: number;
    attempts: number;
    content?: { text?: string; html?: string };
  }) {
    const worker = workers.find((w) => w.name === "us-east-1-transaction")!;
    return worker.processor({
      id: email.id,
      data: {
        emailId: email.id,
        timestamp: Date.now(),
        teamId: email.teamId,
        content: job.content,
      },
      attemptsMade: job.attemptsMade,
      opts: { attempts: job.attempts },
    } as unknown as Parameters<Processor>[0]);
  }

  it("throws a throttled send back to the queue while attempts remain", async () => {
    mockSendRawEmail.mockRejectedValueOnce(throttleError);

    await expect(
      process({ attemptsMade: 0, attempts: 3 }),
    ).rejects.toBeInstanceOf(ThrottledSendError);

    // not failed: the job's backoff retries it
    expect(mockDb.emailEvent.create).not.toHaveBeenCalled();
    expect(mockDb.email.update).not.toHaveBeenCalled();
    expect(mockLogger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ emailId: email.id, attempt: 1, attempts: 3 }),
      expect.stringContaining("retry"),
    );
  });

  it("leaves an already queued job pending when SEND is disabled before execution", async () => {
    const originalEnabled = (env as { DZ23_MODULE_SEND_ENABLED?: boolean })
      .DZ23_MODULE_SEND_ENABLED;
    try {
      (env as { DZ23_MODULE_SEND_ENABLED?: boolean }).DZ23_MODULE_SEND_ENABLED =
        false;

      await expect(
        process({ attemptsMade: 0, attempts: 3 }),
      ).resolves.toBeUndefined();

      expect(mockSendRawEmail).not.toHaveBeenCalled();
      expect(mockDb.mailOutbox.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ emailId: email.id }),
          data: expect.objectContaining({
            status: "PENDING",
            lastError: "SEND module disabled before worker execution",
          }),
        }),
      );
    } finally {
      (env as { DZ23_MODULE_SEND_ENABLED?: boolean }).DZ23_MODULE_SEND_ENABLED =
        originalEnabled;
    }
  });

  it("skips a duplicate worker that cannot atomically claim the outbox", async () => {
    mockDb.mailOutbox.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      process({ attemptsMade: 0, attempts: 3 }),
    ).resolves.toBeUndefined();

    expect(mockSendRawEmail).not.toHaveBeenCalled();
    expect(mockDb.emailEvent.create).not.toHaveBeenCalled();
    expect(mockDb.email.update).not.toHaveBeenCalled();
    expect(mockLogger.warn).toHaveBeenCalledWith(
      { emailId: email.id, teamId: email.teamId },
      expect.stringContaining("Skipping stale email job"),
    );
  });

  it("doesn't retry a server error or dropped connection: SES may have accepted it", async () => {
    // A retry could send the customer's email twice (SES has no idempotency
    // key), so these are recorded as failed, as before.
    mockSendRawEmail.mockRejectedValueOnce(transientError);

    await expect(
      process({ attemptsMade: 0, attempts: 3 }),
    ).resolves.toBeUndefined();
    expect(mockDb.email.update).toHaveBeenCalledWith({
      where: { id: email.id },
      data: { latestStatus: "FAILED" },
    });

    vi.clearAllMocks();
    mockDb.email.findUnique.mockResolvedValue(email);
    mockCheckEmailLimit.mockResolvedValue({ isLimitReached: false });
    const dropped = Object.assign(new Error("socket hang up"), {
      name: "TimeoutError",
      $retryable: { throttling: false },
    });
    mockSendRawEmail.mockRejectedValueOnce(dropped);
    await expect(
      process({ attemptsMade: 0, attempts: 3 }),
    ).resolves.toBeUndefined();
    expect(mockDb.email.update).toHaveBeenCalledWith({
      where: { id: email.id },
      data: { latestStatus: "FAILED" },
    });
  });

  it("records FAILED when a retryable send is on its last attempt", async () => {
    mockSendRawEmail.mockRejectedValueOnce(throttleError);

    await expect(
      process({ attemptsMade: 2, attempts: 3 }),
    ).resolves.toBeUndefined();

    expect(mockDb.emailEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        emailId: email.id,
        status: "FAILED",
        data: { error: throttleError.toString() },
      }),
    });
    expect(mockDb.email.update).toHaveBeenCalledWith({
      where: { id: email.id },
      data: { latestStatus: "FAILED" },
    });
  });

  it("never retries when SES accepted the email but saving that failed", async () => {
    mockSendRawEmail.mockResolvedValueOnce("ses-message-id");
    mockDb.email.update.mockRejectedValue(new Error("db down"));
    mockDb.emailEvent.create.mockRejectedValue(new Error("db down"));

    const outcome = process({ attemptsMade: 0, attempts: 3 });
    // Unrecoverable: the queue fails the job instead of sending it again.
    await expect(outcome).rejects.toBeInstanceOf(UnrecoverableError);
    expect(mockSendRawEmail).toHaveBeenCalledTimes(1);
  });

  it("records FAILED at once for a terminal error", async () => {
    mockSendRawEmail.mockRejectedValueOnce(terminalError);

    await expect(
      process({ attemptsMade: 0, attempts: 3 }),
    ).resolves.toBeUndefined();

    expect(mockDb.emailEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ status: "FAILED" }),
    });
    expect(mockDb.email.update).toHaveBeenCalledWith({
      where: { id: email.id },
      data: { latestStatus: "FAILED" },
    });
  });

  it("records the SES message id on a successful send", async () => {
    mockSendRawEmail.mockResolvedValueOnce("ses-message-id");

    await process({ attemptsMade: 0, attempts: 3 });

    expect(mockDb.email.update).toHaveBeenCalledWith({
      where: { id: email.id },
      data: {
        sesEmailId: "ses-message-id",
        latestStatus: "SENT",
        text: email.text,
        attachments: null,
        headers: null,
      },
    });
    expect(mockDb.emailEvent.create).toHaveBeenCalledWith({
      data: {
        emailId: email.id,
        status: "SENT",
        data: {
          transport: "smtp",
          transportMessageId: "ses-message-id",
        },
        teamId: email.teamId,
      },
    });
    expect(mockWebhookEmit).toHaveBeenCalledWith(
      email.teamId,
      "email.sent",
      expect.objectContaining({
        id: email.id,
        status: "SENT",
        from: email.from,
        to: email.to,
        metadata: {
          transport: "smtp",
          transportMessageId: "ses-message-id",
        },
      }),
      { domainId: email.domainId },
    );
  });

  it("keeps an accepted SMTP delivery SENT when webhook emission fails", async () => {
    mockSendRawEmail.mockResolvedValueOnce("ses-message-id");
    mockWebhookEmit.mockRejectedValueOnce(new Error("webhook queue down"));

    await expect(process({ attemptsMade: 0, attempts: 3 })).resolves.toBeUndefined();

    expect(mockDb.email.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ latestStatus: "SENT" }),
      }),
    );
    expect(mockDb.emailEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "SENT" }),
      }),
    );
    expect(mockLogger.error).toHaveBeenCalledWith(
      expect.objectContaining({ emailId: email.id }),
      expect.stringContaining("owned SMTP sent webhook"),
    );
  });

  it.each([
    { queueOnly: true, openTracking: true, expected: "open" },
    { queueOnly: true, openTracking: false, expected: "general" },
    { queueOnly: false, openTracking: true, expected: "full" },
    { queueOnly: false, openTracking: false, expected: "click" },
  ])(
    "uses the $expected SES configuration on a click-tracking domain (queueOnly=$queueOnly, openTracking=$openTracking)",
    async ({ queueOnly, openTracking, expected }) => {
      mockDb.domain.findUnique.mockResolvedValue({
        region: "us-east-1",
        clickTracking: true,
        openTracking,
      });
      mockDb.email.findUnique.mockResolvedValue({
        ...email,
        domainId: 1,
        ...(queueOnly && { html: null, text: null }),
      });
      mockSendRawEmail.mockResolvedValueOnce("ses-message-id");

      await process({
        attemptsMade: 0,
        attempts: 3,
        content: queueOnly
          ? { html: '<a href="https://example.com/invite">Join</a>' }
          : undefined,
      });

      expect(mockSendRawEmail).toHaveBeenCalledWith(
        expect.objectContaining({ configurationSetName: expected }),
      );
    },
  );

  it("sends a body that came with the job and doesn't store it", async () => {
    mockDb.email.findUnique.mockResolvedValue({
      ...email,
      html: null,
      text: null,
    });
    mockSendRawEmail.mockResolvedValueOnce("ses-message-id");

    await process({
      attemptsMade: 0,
      attempts: 3,
      content: { text: "Your code: ABC123", html: "<p>ABC123</p>" },
    });

    expect(mockSendRawEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "Your code: ABC123",
        html: "<p>ABC123</p>",
      }),
    );
    expect(mockDb.email.update).toHaveBeenCalledWith({
      where: { id: email.id },
      data: {
        sesEmailId: "ses-message-id",
        latestStatus: "SENT",
        attachments: null,
        headers: null,
      },
    });
  });

  it("uses the owned SMTP path without requiring an SES setting", async () => {
    const originalTransport = (env as { DZ23_MAIL_TRANSPORT?: string })
      .DZ23_MAIL_TRANSPORT;
    try {
      (env as { DZ23_MAIL_TRANSPORT?: string }).DZ23_MAIL_TRANSPORT = "smtp";
      mockGetConfigurationSetName.mockRejectedValueOnce(
        new Error("SES settings must not be consulted for owned SMTP"),
      );
      mockSendRawEmail.mockResolvedValueOnce("smtp-message-id");

      await expect(
        process({ attemptsMade: 0, attempts: 3 }),
      ).resolves.toBeUndefined();

      expect(mockGetConfigurationSetName).not.toHaveBeenCalled();
      expect(mockSendRawEmail).toHaveBeenCalledWith(
        expect.objectContaining({ configurationSetName: undefined }),
      );
    } finally {
      (env as { DZ23_MAIL_TRANSPORT?: string }).DZ23_MAIL_TRANSPORT =
        originalTransport;
    }
  });

  it("fails the durable job closed when production is configured for SES", async () => {
    const originalNodeEnv = (env as { NODE_ENV?: string }).NODE_ENV;
    const originalTransport = (env as { DZ23_MAIL_TRANSPORT?: string })
      .DZ23_MAIL_TRANSPORT;
    try {
      (env as { NODE_ENV?: string }).NODE_ENV = "production";
      (env as { DZ23_MAIL_TRANSPORT?: string }).DZ23_MAIL_TRANSPORT = "ses";

      await expect(
        process({ attemptsMade: 0, attempts: 3 }),
      ).resolves.toBeUndefined();

      expect(mockSendRawEmail).not.toHaveBeenCalled();
      expect(mockDb.mailOutbox.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            emailId: email.id,
            status: { not: "COMPLETED" },
            leaseToken: expect.any(String),
          }),
          data: expect.objectContaining({
            status: "FAILED",
            lastError: "Production requires the DZ23 SMTP transport",
          }),
        }),
      );
    } finally {
      (env as { NODE_ENV?: string }).NODE_ENV = originalNodeEnv;
      (env as { DZ23_MAIL_TRANSPORT?: string }).DZ23_MAIL_TRANSPORT =
        originalTransport;
    }
  });
});
