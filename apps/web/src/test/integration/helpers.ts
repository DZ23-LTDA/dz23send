import { Prisma } from "@prisma/client";
import { db } from "~/server/db";
import { getRedis } from "~/server/redis";

export const integrationEnabled = process.env.RUN_INTEGRATION === "true";

/**
 * Integration fixtures share one Redis/Postgres pair, while some tests start
 * BullMQ workers in module scope or leave a job in flight during teardown.
 * Stop the owned email workers before truncating so an old job cannot mutate a
 * newly-created fixture after IDs have been reused.
 */
type ClosableWorker = {
  close: (force?: boolean) => Promise<void>;
  disconnect?: () => Promise<void>;
};

function bounded<T>(operation: Promise<T>, timeoutMs = 5_000) {
  return Promise.race([
    operation,
    new Promise<T>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

function isClosableWorker(value: unknown): value is ClosableWorker {
  return (
    typeof value === "object" &&
    value !== null &&
    "close" in value &&
    typeof value.close === "function"
  );
}

async function closeWorker(worker: unknown) {
  if (!isClosableWorker(worker)) return;

  let gracefullyClosed = false;
  await Promise.race([
    worker
      .close()
      .then(() => {
        gracefullyClosed = true;
      })
      .catch(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, 30_000)),
  ]);
  if (!gracefullyClosed) {
    // Integration teardown owns these workers. Force-close only after the
    // grace window so an in-flight fixture job can finish without racing the
    // Prisma/Redis shutdown below.
    await Promise.race([
      worker.close(true).catch(() => undefined),
      new Promise<void>((resolve) => setTimeout(resolve, 5_000)),
    ]);
  }
  if (worker.disconnect) {
    await Promise.race([
      worker.disconnect().catch(() => undefined),
      new Promise<void>((resolve) => setTimeout(resolve, 5_000)),
    ]);
  }
}

/**
 * Integration fixtures share one Redis/Postgres pair, while queue services
 * start module-level BullMQ workers. Stop every shared worker before
 * truncating so an older job cannot mutate the next fixture.
 */
export async function resetSharedQueueWorkers() {
  const { EmailQueueService } =
    await import("~/server/service/email-queue-service");
  const { WebhookQueueService } =
    await import("~/server/service/webhook-service");
  const { ContactQueueService } =
    await import("~/server/service/contact-queue-service");

  const email = EmailQueueService as unknown as {
    initialized: boolean;
    transactionalQueue?: Map<string, { close: () => Promise<void> }>;
    transactionalWorker?: Map<string, ClosableWorker>;
    marketingQueue?: Map<string, { close: () => Promise<void> }>;
    marketingWorker?: Map<string, ClosableWorker>;
  };

  const webhook = WebhookQueueService as unknown as {
    queueInstance?: { close: () => Promise<void> };
    workerInstance?: ClosableWorker;
  };
  const contact = ContactQueueService as unknown as {
    queueInstance?: { close: () => Promise<void> };
    workerInstance?: ClosableWorker;
  };

  const transactionalQueue = email.transactionalQueue;
  const marketingQueue = email.marketingQueue;

  await Promise.all(
    [
      ...(email.transactionalWorker?.values() ?? []),
      ...(email.marketingWorker?.values() ?? []),
      webhook.workerInstance,
      contact.workerInstance,
    ]
      .filter(isClosableWorker)
      .map((worker) => closeWorker(worker)),
  );
  await Promise.all(
    [
      ...(transactionalQueue?.values() ?? []),
      ...(marketingQueue?.values() ?? []),
      webhook.queueInstance,
      contact.queueInstance,
    ]
      .filter(
        (queue): queue is { close: () => Promise<void> } =>
          typeof queue?.close === "function",
      )
      .map((queue) =>
        Promise.race([
          queue.close().catch(() => undefined),
          new Promise<void>((resolve) => setTimeout(resolve, 5_000)),
        ]),
      ),
  );

  email.transactionalWorker?.clear();
  email.marketingWorker?.clear();
  transactionalQueue?.clear();
  marketingQueue?.clear();
  email.initialized = false;

  webhook.workerInstance = undefined;
  webhook.queueInstance = undefined;
  contact.workerInstance = undefined;
  contact.queueInstance = undefined;
}

export async function resetDatabase() {
  const rows = await db.$queryRaw<Array<{ tablename: string }>>(Prisma.sql`
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename != '_prisma_migrations'
  `);

  if (rows.length === 0) {
    return;
  }

  const tables = rows.map((row) => `"public"."${row.tablename}"`).join(", ");

  await resetSharedQueueWorkers();

  // Do not restart identities: a delayed job from a fixture that is being
  // torn down must never target a new tenant that received the same integer
  // ID. Tests use returned IDs, not a hard-coded first row.
  await db.$transaction(
    async (tx) => {
      // Vitest normally uses one worker, but CI can leave more than one test
      // process alive while a file is tearing down. Serialize the destructive
      // fixture reset and its catalog seed at the database boundary.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('dz23.integration.reset'))`;
      await tx.$executeRawUnsafe(`TRUNCATE TABLE ${tables} CASCADE;`);

      // Migrations seed the first commercial catalog in a real environment, but
      // this helper truncates every application table between integration tests.
      // Recreate that immutable reference snapshot so subscription FKs remain
      // meaningful after a reset.
      await tx.planCatalogVersion.create({
        data: {
          id: "catalog-v1",
          version: 1,
          effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
          entries: {
            create: [
              {
                id: "catalog-v1-free",
                plan: "FREE",
                monthlyPriceCents: 0,
                includedUnits: 3000,
                unitPriceCents: 0,
              },
              {
                id: "catalog-v1-basic",
                plan: "BASIC",
                monthlyPriceCents: 1000,
                includedUnits: 25000,
                unitPriceCents: 1,
              },
            ],
          },
        },
      });
    },
    { maxWait: 120_000, timeout: 120_000 },
  );
}

export async function resetRedis() {
  await getRedis().flushdb();
}

export async function closeIntegrationConnections() {
  // Workers may still be processing a queued job while a suite tears down.
  // Close them before Prisma/Redis so a late quota lookup cannot hit a closed
  // Prisma engine and surface an opaque "Response from the Engine was empty".
  await bounded(resetSharedQueueWorkers());
  // Do not race the singleton Prisma client against the next integration file.
  // A timed Promise.race can return while $disconnect is still tearing down the
  // engine, causing the next fixture to observe an empty engine response.
  await db.$disconnect();

  const redis = getRedis();
  if (redis.status !== "end") {
    await redis.quit();
    if (redis.status !== "end") redis.disconnect();
  }
}
