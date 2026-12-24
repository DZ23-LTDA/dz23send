import { Queue, UnrecoverableError, Worker } from "bullmq";
import { env } from "~/env";
import { EmailAttachment } from "~/types";
import { convert as htmlToText } from "html-to-text";
import { getConfigurationSetName } from "~/utils/ses-utils";
import { db } from "../db";
import { sendOwnedSmtpEmail } from "../mail/owned-smtp";
import {
  markDeliveryAccepted,
  markDeliverySubmissionStarted,
  stageDeliveryRecipients,
} from "../mail/delivery-recipients";
import {
  claimRecoverableMailOutbox,
  markMailOutboxCompleted,
  markMailOutboxEnqueued,
  markMailOutboxFailed,
  markMailOutboxPending,
  markMailOutboxProcessing,
  markMailOutboxSubmissionStarted,
  stageMailOutbox,
  type MailOutboxPayload,
} from "../mail/mail-outbox";
import { getRedis, BULL_PREFIX } from "../redis";
import { DEFAULT_QUEUE_OPTIONS } from "../queue/queue-constants";
import { logger } from "../logger/log";
import { countMailboxes } from "../utils/from-address";
import { createWorkerHandler, TeamJob } from "../queue/bullmq-context";
import { LimitService } from "./limit-service";
import { commitEmailQuota, releaseEmailQuota } from "./email-quota-reservation";
import { emitOwnedSmtpSentWebhook } from "./owned-smtp-webhook";
import {
  BUILT_IN_CONTACT_VARIABLES,
  replaceContactVariables,
} from "../utils/contact-variable-replacement";
// Notifications about limits are handled inside LimitService.

type QueueEmailJob = TeamJob<{
  emailId: string;
  timestamp: number;
  unsubUrl?: string;
  isBulk?: boolean;
  /** The body, when it isn't stored on the email (system emails). */
  content?: { text?: string; html?: string };
  inReplyToMessageId?: string;
  leaseToken?: string;
}>;

// A queued email is retried only when SES explicitly refused it for sending
// too fast: then SES definitely didn't accept it, so a retry can't send it
// twice. Anything else (a server error, a dropped connection, a timeout) may
// have been accepted already, and SES has no idempotency key, so it's still
// recorded as FAILED rather than risk a duplicate to the customer's recipient.
const EMAIL_MAX_ATTEMPTS = 3;
const EMAIL_BASE_BACKOFF_MS = 5_000;

const EMAIL_JOB_OPTIONS = {
  ...DEFAULT_QUEUE_OPTIONS,
  attempts: EMAIL_MAX_ATTEMPTS,
  // Jitter spreads retries out, so a throttled burst doesn't retry in lockstep.
  backoff: { type: "exponential", delay: EMAIL_BASE_BACKOFF_MS, jitter: 0.5 },
};

/** Marks the one failure the queue may retry: SES throttled the send. */
export class ThrottledSendError extends Error {
  constructor(readonly original: unknown) {
    super(
      `SES throttled the send: ${String((original as Error)?.message ?? original)}`,
    );
    this.name = "ThrottledSendError";
  }
}

/**
 * Only a throttled send goes back to the queue for a retry. Anything else
 * that escapes (e.g. SES accepted the email but saving that failed) must never
 * be retried: the retry would send the email again.
 */
async function executeEmailOnce(job: QueueEmailJob) {
  try {
    await executeEmail(job);
  } catch (error) {
    if (error instanceof ThrottledSendError) throw error;
    throw new UnrecoverableError(
      `[EmailQueueService]: not retried: ${(error as Error)?.message ?? String(error)}`,
    );
  }
}

/** SES refused the send for the account's send rate: it wasn't accepted. */
export function isThrottledSendError(error: any): boolean {
  const name = String(error?.name ?? error?.Code ?? "");
  return (
    name === "TooManyRequestsException" ||
    name === "ThrottlingException" ||
    name === "Throttling" ||
    error?.$metadata?.httpStatusCode === 429
  );
}

function attachWorkerObservability(worker: Worker, queueName: string) {
  worker.on("ready", () => {
    logger.info(
      { queue: queueName },
      "[EmailQueueService]: BullMQ worker ready",
    );
  });
  worker.on("error", (error) => {
    logger.error(
      { queue: queueName, err: error },
      "[EmailQueueService]: BullMQ worker error",
    );
  });
  worker.on("failed", (job, error) => {
    logger.error(
      { queue: queueName, jobId: job?.id, err: error },
      "[EmailQueueService]: BullMQ job failed",
    );
  });
  worker.on("stalled", (jobId) => {
    logger.warn(
      { queue: queueName, jobId },
      "[EmailQueueService]: BullMQ job stalled",
    );
  });
  worker.on("closed", () => {
    logger.info(
      { queue: queueName },
      "[EmailQueueService]: BullMQ worker closed",
    );
  });

  return worker;
}

function createQueueAndWorker(region: string, quota: number, suffix: string) {
  const connection = getRedis();

  const queueName = `${region}-${suffix}`;

  const queue = new Queue(queueName, {
    connection,
    prefix: BULL_PREFIX,
    skipVersionCheck: true,
  });

  // TODO: Add team context to job data when queueing
  const worker = env.DZ23_MODULE_SEND_ENABLED
    ? attachWorkerObservability(
        new Worker(queueName, createWorkerHandler(executeEmailOnce), {
          concurrency: quota,
          connection,
          prefix: BULL_PREFIX,
          skipVersionCheck: true,
        }),
        queueName,
      )
    : undefined;

  return { queue, worker };
}

export class EmailQueueService {
  private static initialized = false;
  public static transactionalQueue = new Map<string, Queue<QueueEmailJob>>();
  private static transactionalWorker = new Map<string, Worker>();
  public static marketingQueue = new Map<string, Queue<QueueEmailJob>>();
  private static marketingWorker = new Map<string, Worker>();

  public static initializeQueue(
    region: string,
    quota: number,
    transactionalQuotaPercentage: number,
  ) {
    logger.info(
      { region },
      `[EmailQueueService]: Initializing queue for region`,
    );

    const transactionalQuota = Math.floor(
      (quota * transactionalQuotaPercentage) / 100,
    );
    const marketingQuota = quota - transactionalQuota;

    if (this.transactionalQueue.has(region)) {
      logger.info(
        { region, transactionalQuota },
        `[EmailQueueService]: Updating transactional quota for region`,
      );
      const transactionalWorker = this.transactionalWorker.get(region);
      if (transactionalWorker) {
        transactionalWorker.concurrency =
          transactionalQuota !== 0 ? transactionalQuota : 1;
      }
    } else {
      logger.info(
        { region, transactionalQuota },
        `[EmailQueueService]: Creating transactional queue for region`,
      );
      const { queue: transactionalQueue, worker: transactionalWorker } =
        createQueueAndWorker(
          region,
          transactionalQuota !== 0 ? transactionalQuota : 1,
          "transaction",
        );
      this.transactionalQueue.set(region, transactionalQueue);
      if (transactionalWorker) {
        this.transactionalWorker.set(region, transactionalWorker);
      }
    }

    if (this.marketingQueue.has(region)) {
      logger.info(
        { region, marketingQuota },
        `[EmailQueueService]: Updating marketing quota for region`,
      );
      const marketingWorker = this.marketingWorker.get(region);
      if (marketingWorker) {
        marketingWorker.concurrency = marketingQuota !== 0 ? marketingQuota : 1;
      }
    } else {
      logger.info(
        { region, marketingQuota },
        `[EmailQueueService]: Creating marketing queue for region`,
      );
      const { queue: marketingQueue, worker: marketingWorker } =
        createQueueAndWorker(
          region,
          marketingQuota !== 0 ? marketingQuota : 1,
          "marketing",
        );
      this.marketingQueue.set(region, marketingQueue);
      if (marketingWorker) {
        this.marketingWorker.set(region, marketingWorker);
      }
    }
  }

  public static async queueEmail(
    emailId: string,
    teamId: number,
    region: string,
    transactional: boolean,
    unsubUrl?: string,
    delay?: number,
    content?: { text?: string; html?: string },
    inReplyToMessageId?: string,
  ) {
    if (!this.initialized) {
      await this.init();
    }
    const queue = transactional
      ? this.transactionalQueue.get(region)
      : this.marketingQueue.get(region);
    const isBulk = !transactional;
    await stageMailOutbox(db, {
      emailId,
      teamId,
      region,
      transactional,
      unsubUrl,
      delay,
      content,
      inReplyToMessageId,
    });
    if (!env.DZ23_MODULE_SEND_ENABLED) {
      logger.warn(
        { emailId, teamId, region },
        "[EmailQueueService]: SEND module disabled; keeping mail outbox pending",
      );
      return;
    }
    if (!queue) {
      throw new Error(`Queue for region ${region} not found`);
    }
    try {
      await queue.add(
        emailId,
        {
          emailId,
          timestamp: Date.now(),
          unsubUrl,
          isBulk,
          teamId,
          content,
          inReplyToMessageId,
        },
        { jobId: emailId, delay, ...EMAIL_JOB_OPTIONS },
      );
      await markMailOutboxEnqueued(db, emailId);
    } catch (error) {
      logger.error(
        { emailId, err: error },
        "[EmailQueueService]: Redis queue unavailable; mail outbox remains pending",
      );
      throw error;
    }
  }

  /**
   * Efficiently queues multiple pre-defined email jobs using BullMQ's addBulk.
   * Jobs are grouped by region and type (transactional/marketing) before queuing.
   *
   * @param jobs - Array of job details to queue.
   * @returns A promise that resolves when all bulk additions are attempted.
   */
  public static async queueBulk(
    jobs: {
      emailId: string;
      teamId: number;
      region: string;
      transactional: boolean;
      unsubUrl?: string;
      delay?: number;
      timestamp?: number; // Optional: pass timestamp if needed for data
    }[],
  ): Promise<void> {
    if (jobs.length === 0) {
      logger.info("[EmailQueueService]: No jobs provided for bulk queue.");
      return;
    }

    if (!this.initialized) {
      await this.init();
    }

    await Promise.all(
      jobs.map((job) =>
        stageMailOutbox(db, {
          emailId: job.emailId,
          teamId: job.teamId,
          region: job.region,
          transactional: job.transactional,
          unsubUrl: job.unsubUrl,
          delay: job.delay,
        }),
      ),
    );

    if (!env.DZ23_MODULE_SEND_ENABLED) {
      logger.warn(
        { count: jobs.length },
        "[EmailQueueService]: SEND module disabled; keeping bulk outbox pending",
      );
      return;
    }

    logger.info(
      { count: jobs.length },
      `[EmailQueueService]: Starting bulk queue for jobs.`,
    );

    // Group jobs by region and type
    const groupedJobs = jobs.reduce(
      (acc, job) => {
        const key = `${job.region}-${job.transactional ? "transactional" : "marketing"}`;
        if (!acc[key]) {
          acc[key] = {
            queue: job.transactional
              ? this.transactionalQueue.get(job.region)
              : this.marketingQueue.get(job.region),
            region: job.region,
            transactional: job.transactional,
            jobDetails: [],
          };
        }
        acc[key]?.jobDetails.push(job);
        return acc;
      },
      {} as Record<
        string,
        {
          queue: Queue | undefined;
          region: string;
          transactional: boolean;
          jobDetails: typeof jobs;
        }
      >,
    );

    const bulkAddPromises: Promise<void>[] = [];
    const queueErrors: Error[] = [];

    for (const groupKey in groupedJobs) {
      const group = groupedJobs[groupKey];
      if (!group || !group.queue) {
        const error = new Error(
          `Queue not found for group during bulk add: ${groupKey}`,
        );
        queueErrors.push(error);
        logger.error(
          { groupKey, count: group?.jobDetails?.length ?? 0, err: error },
          `[EmailQueueService]: Queue not found for group during bulk add; outbox rows remain pending`,
        );
        continue;
      }

      const queue = group.queue;
      const isBulk = !group.transactional;
      const bulkData = group.jobDetails.map((job) => ({
        name: job.emailId, // Use emailId as job name (matches single queue logic)
        data: {
          emailId: job.emailId,
          timestamp: job.timestamp ?? Date.now(),
          unsubUrl: job.unsubUrl,
          isBulk,
          teamId: job.teamId,
        },
        opts: {
          jobId: job.emailId, // Use emailId as jobId
          delay: job.delay,
          ...EMAIL_JOB_OPTIONS, // Retries a transient send failure
        },
      }));

      logger.info(
        { count: bulkData.length, queue: queue.name },
        `[EmailQueueService]: Adding jobs to queue`,
      );
      bulkAddPromises.push(
        queue.addBulk(bulkData).then(async () => {
          await Promise.all(
            group.jobDetails.map((job) =>
              markMailOutboxEnqueued(db, job.emailId),
            ),
          );
          return;
        }),
      );
    }

    const results = await Promise.allSettled(bulkAddPromises);
    const failures = [
      ...queueErrors,
      ...results
        .filter(
          (result): result is PromiseRejectedResult =>
            result.status === "rejected",
        )
        .map((result) => result.reason),
    ];
    if (failures.length > 0) {
      for (const failure of failures) {
        logger.error(
          { err: failure },
          `[EmailQueueService]: Redis queue unavailable; bulk mail outbox remains pending`,
        );
      }
      throw new AggregateError(
        failures,
        `Failed to enqueue ${failures.length} bulk mail queue group(s)`,
      );
    }
    logger.info(
      "[EmailQueueService]: Finished processing bulk queue requests.",
    );
  }

  public static async changeDelay(
    emailId: string,
    region: string,
    transactional: boolean,
    delay: number,
  ) {
    if (!this.initialized) {
      await this.init();
    }
    const queue = transactional
      ? this.transactionalQueue.get(region)
      : this.marketingQueue.get(region);
    if (!queue) {
      throw new Error(`Queue for region ${region} not found`);
    }

    const job = await queue.getJob(emailId);
    if (!job) {
      throw new Error(`Job ${emailId} not found`);
    }
    await job.changeDelay(delay);
  }

  public static async chancelEmail(
    emailId: string,
    region: string,
    transactional: boolean,
  ) {
    if (!this.initialized) {
      await this.init();
    }
    const queue = transactional
      ? this.transactionalQueue.get(region)
      : this.marketingQueue.get(region);
    if (!queue) {
      throw new Error(`Queue for region ${region} not found`);
    }

    const job = await queue.getJob(emailId);
    if (!job) {
      throw new Error(`Job ${emailId} not found`);
    }
    await job.remove();
  }

  public static async init() {
    // Legacy SES rows can remain in an upgraded database, but they must not
    // select rates or regions for the DZ23-owned SMTP runtime.
    const sesSettings =
      env.NODE_ENV === "production" && env.DZ23_MAIL_TRANSPORT === "smtp"
        ? []
        : await db.sesSetting.findMany();
    for (const sesSetting of sesSettings) {
      this.initializeQueue(
        sesSetting.region,
        sesSetting.sesEmailRateLimit,
        sesSetting.transactionalQuota,
      );
    }
    if (sesSettings.length === 0 && env.DZ23_MAIL_TRANSPORT === "smtp") {
      this.initializeQueue(env.AWS_DEFAULT_REGION, 1, 100);
    }
    this.initialized = true;
    await this.reconcilePendingMailOutbox();
  }

  public static async reconcilePendingMailOutbox() {
    let enqueued = 0;
    let pending = 0;
    let skipped = 0;
    if (!env.DZ23_MODULE_SEND_ENABLED) {
      logger.warn(
        "[EmailQueueService]: SEND module disabled; leaving recoverable outbox rows pending",
      );
      return { claimed: 0, enqueued, pending, skipped, disabled: true };
    }
    const rows = await claimRecoverableMailOutbox(db, {
      limit: 100,
      includeFuture: true,
    });
    for (const row of rows) {
      const payload = row.payload as unknown as MailOutboxPayload;
      const queue = payload.transactional
        ? this.transactionalQueue.get(payload.region)
        : this.marketingQueue.get(payload.region);
      if (!queue) {
        await markMailOutboxPending(
          db,
          row.emailId,
          `No queue configured for region ${payload.region}`,
        );
        skipped += 1;
        pending += 1;
        continue;
      }

      try {
        await queue.add(
          payload.emailId,
          {
            emailId: payload.emailId,
            timestamp: Date.now(),
            unsubUrl: payload.unsubUrl,
            isBulk: !payload.transactional,
            teamId: payload.teamId,
            content: payload.content,
            inReplyToMessageId: payload.inReplyToMessageId,
            leaseToken: row.leaseToken ?? undefined,
          },
          {
            jobId: payload.emailId,
            delay: Math.max(0, row.availableAt.getTime() - Date.now()),
            ...EMAIL_JOB_OPTIONS,
          },
        );
        await markMailOutboxEnqueued(db, row.emailId);
        enqueued += 1;
      } catch (error) {
        await markMailOutboxPending(db, row.emailId, String(error));
        pending += 1;
        logger.error(
          { emailId: row.emailId, err: error },
          "[EmailQueueService]: Failed to recover mail outbox row",
        );
      }
    }
    return {
      claimed: rows.length,
      enqueued,
      pending,
      skipped,
      disabled: false,
    };
  }
}

async function executeEmail(job: QueueEmailJob) {
  if (!env.DZ23_MODULE_SEND_ENABLED) {
    await markMailOutboxPending(
      db,
      job.data.emailId,
      "SEND module disabled before worker execution",
    );
    logger.warn(
      { emailId: job.data.emailId, teamId: job.data.teamId },
      "[EmailQueueService]: SEND module disabled; worker left outbox pending",
    );
    return;
  }
  const attempt = job.attemptsMade + 1;
  logger.info(
    { emailId: job.data.emailId, elapsed: Date.now() - job.data.timestamp },
    `[EmailQueueService]: Executing email job`,
  );

  const email = await db.email.findUnique({
    where: { id: job.data.emailId },
  });

  const domain = email?.domainId
    ? await db.domain.findUnique({
        where: {
          id_teamId: {
            id: email.domainId,
            teamId: email.teamId,
          },
        },
      })
    : null;

  if (!email) {
    logger.info(
      { emailId: job.data.emailId },
      `[EmailQueueService]: Email not found, skipping`,
    );
    return;
  }

  // A queue retry or a recovery race can deliver the same payload to more
  // than one worker. Only the worker that atomically claims the durable row
  // may reset the submission marker and perform SMTP I/O. A stale worker must
  // leave the winner's PROCESSING/COMPLETED/FAILED state untouched; otherwise
  // it can reset an in-flight marker and turn a successful delivery into a
  // false terminal failure.
  const processingClaim = await markMailOutboxProcessing(
    db,
    email.id,
    job.data.leaseToken,
  );
  if (processingClaim.count !== 1) {
    logger.warn(
      { emailId: email.id, teamId: job.data.teamId },
      "[EmailQueueService]: Skipping stale email job without outbox claim",
    );
    return;
  }

  const attachments: Array<EmailAttachment> = email.attachments
    ? JSON.parse(email.attachments)
    : [];

  logger.info({ domain }, `Domain`);

  const content = job.data.content;
  // SES click events would expose links from queue-only mail in logs and webhooks.
  const usesOwnSmtp = env.DZ23_MAIL_TRANSPORT === "smtp";

  // Production mail must stay on the DZ23-operated transport. Keep the
  // legacy branch available for local compatibility, but fail the durable job
  // instead of leaving it stuck in PROCESSING when misconfigured.
  if (env.NODE_ENV === "production" && !usesOwnSmtp) {
    const error = new Error("Production requires the DZ23 SMTP transport");
    await markMailOutboxFailed(db, email.id, error, processingClaim.leaseToken);
    logger.error(
      { emailId: email.id },
      "[EmailQueueService]: Refused third-party mail transport in production",
    );
    return;
  }

  const configurationSetName = usesOwnSmtp
    ? undefined
    : ((await getConfigurationSetName(
        !content && (domain?.clickTracking ?? false),
        domain?.openTracking ?? false,
        domain?.region ?? env.AWS_DEFAULT_REGION,
      )) ?? undefined);

  if (!usesOwnSmtp && !configurationSetName) {
    const error = new Error(
      "Legacy SES transport requires a configured configuration set",
    );
    await markMailOutboxFailed(db, email.id, error, processingClaim.leaseToken);
    logger.error(
      { emailId: email.id },
      "[EmailQueueService]: Refused SES delivery without configuration set",
    );
    return;
  }

  logger.info({ emailId: email.id }, `[EmailQueueService]: Sending email`);
  const unsubUrl = job.data.unsubUrl;
  const isBulk = job.data.isBulk;
  let quotaReserved = false;
  let submissionStarted = false;

  const html = content ? content.html : (email.html ?? undefined);
  const text = content
    ? content.text
    : email.text
      ? email.text
      : email.campaignId && email.html
        ? htmlToText(email.html)
        : undefined;
  let subject = email.subject;

  if (email.campaignId && email.contactId && subject.includes("{{")) {
    const contact = await db.contact.findUnique({
      where: { id: email.contactId },
      include: {
        contactBook: {
          select: { variables: true },
        },
      },
    });

    if (contact) {
      subject = replaceContactVariables(subject, contact, [
        ...BUILT_IN_CONTACT_VARIABLES,
        ...contact.contactBook.variables,
      ]);

      if (subject !== email.subject) {
        await db.email.update({
          where: { id: email.id },
          data: { subject },
        });
      }
    }
  }

  let inReplyToMessageId: string | undefined = undefined;

  if (email.inReplyToId) {
    const replyEmail = await db.email.findUnique({
      where: {
        id: email.inReplyToId,
      },
    });

    if (replyEmail && replyEmail.sesEmailId) {
      inReplyToMessageId = replyEmail.sesEmailId;
    }
  }

  try {
    // Check limits right before sending (cloud-only)
    const limitCheck = await LimitService.checkEmailLimit(
      email.teamId,
      email.to,
      {
        id: email.id,
        // Mailboxes as Nodemailer will send them, not array entries.
        recipients: countMailboxes([
          ...email.to,
          ...(email.cc ?? []),
          ...(email.bcc ?? []),
        ]),
        domainId: email.domainId,
      },
    );
    logger.info({ limitCheck }, `[EmailQueueService]: Limit check`);
    if (limitCheck.isLimitReached) {
      await db.emailEvent.create({
        data: {
          emailId: email.id,
          status: "FAILED",
          data: {
            error: "Email sending limit reached",
            reason: limitCheck.reason,
            limit: limitCheck.limit,
          },
          teamId: email.teamId,
        },
      });
      await db.email.update({
        where: { id: email.id },
        data: { latestStatus: "FAILED" },
      });
      await markMailOutboxFailed(
        db,
        email.id,
        limitCheck.reason ?? "send limit reached",
        processingClaim.leaseToken,
      );
      return;
    }
    quotaReserved = limitCheck.limit !== -1 && Boolean(email.domainId);

    const customHeaders = email.headers ? JSON.parse(email.headers) : undefined;

    await stageDeliveryRecipients(db, {
      emailId: email.id,
      teamId: email.teamId,
      attempt,
      recipients: { to: email.to, cc: email.cc ?? [], bcc: email.bcc ?? [] },
    });

    const transportMessageId = `<${email.id}.${attempt}@dz23.local>`;
    await markDeliverySubmissionStarted(db, {
      emailId: email.id,
      attempt,
      transportMessageId,
    });

    const submissionMarker = await markMailOutboxSubmissionStarted(
      db,
      email.id,
      undefined,
      processingClaim.leaseToken,
    );
    if (submissionMarker.count !== 1) {
      throw new Error("Mail outbox submission marker was not acquired");
    }
    submissionStarted = true;

    const messageId = await sendOwnedSmtpEmail({
      to: email.to,
      from: email.from,
      subject,
      replyTo: email.replyTo ?? undefined,
      bcc: email.bcc,
      cc: email.cc,
      text,
      html,
      region: domain?.region ?? env.AWS_DEFAULT_REGION,
      configurationSetName,
      attachments: attachments.length > 0 ? attachments : undefined,
      unsubUrl,
      isBulk,
      inReplyToMessageId: job.data.inReplyToMessageId ?? inReplyToMessageId,
      emailId: email.id,
      transportMessageId,
      sesTenantId: domain?.sesTenantId,
      headers: customHeaders,
    });

    if (quotaReserved) await commitEmailQuota(email.id);
    await markDeliveryAccepted(db, {
      emailId: email.id,
      attempt,
      transportMessageId: messageId,
    });
    await markMailOutboxCompleted(db, email.id, processingClaim.leaseToken);

    logger.info(
      { emailId: email.id, sesEmailId: messageId },
      `[EmailQueueService]: Email sent`,
    );

    // Delete attachments and headers after sending the email. A body that
    // came with the job isn't stored on the email, so it isn't written back.
    await db.email.update({
      where: { id: email.id },
      data: {
        sesEmailId: messageId,
        latestStatus: "SENT",
        ...(content ? {} : { text }),
        attachments: null,
        headers: null,
      },
    });
    await db.emailEvent.create({
      data: {
        emailId: email.id,
        status: "SENT",
        data: {
          transport: "smtp",
          transportMessageId: messageId,
        },
        teamId: email.teamId,
      },
    });
    await emitOwnedSmtpSentWebhook({
      teamId: email.teamId,
      emailId: email.id,
      from: email.from,
      to: email.to,
      campaignId: email.campaignId,
      contactId: email.contactId,
      domainId: email.domainId,
      subject: email.subject,
      transportMessageId: messageId,
    });
  } catch (error: any) {
    if (quotaReserved && !submissionStarted) {
      await releaseEmailQuota(email.id).catch((releaseError) => {
        logger.error(
          { emailId: email.id, err: releaseError },
          "[EmailQueueService]: Failed to release pre-submission quota reservation",
        );
      });
    }
    const attempts = job.opts.attempts ?? 1;

    // A transient send failure is thrown back to the queue while the job has
    // attempts left, so the queue retries the email after its backoff. The
    // email is recorded as FAILED only when the error is terminal or this was
    // the last attempt.
    if (isThrottledSendError(error) && attempt < attempts) {
      await markMailOutboxEnqueued(db, email.id);
      logger.warn(
        { emailId: email.id, attempt, attempts, err: error },
        `[EmailQueueService]: SES throttled the send, the queue will retry the email`,
      );
      throw new ThrottledSendError(error);
    }

    await db.emailEvent.create({
      data: {
        emailId: email.id,
        status: "FAILED",
        data: {
          error: error.toString(),
        },
        teamId: email.teamId,
      },
    });
    await db.email.update({
      where: { id: email.id },
      data: { latestStatus: "FAILED" },
    });
    await markMailOutboxFailed(db, email.id, error, processingClaim.leaseToken);
  }
}
