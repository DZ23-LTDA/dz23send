import { writeFileSync } from "node:fs";
import { afterAll, describe, it } from "vitest";
import { EmailQueueService } from "~/server/service/email-queue-service";
import { integrationEnabled } from "~/test/integration/helpers";

const enabled =
  integrationEnabled &&
  process.env.RUN_REAL_MTA_EXTERNAL_WORKER === "true" &&
  Boolean(process.env.DZ23_EXTERNAL_WORKER_READY_FILE);

const describeExternalWorker = enabled ? describe : describe.skip;

describeExternalWorker("external real mail worker", () => {
  afterAll(async () => {
    const workers = EmailQueueService as unknown as {
      transactionalWorker: Map<string, { close: () => Promise<void> }>;
      marketingWorker: Map<string, { close: () => Promise<void> }>;
    };
    await Promise.all([
      ...[...workers.transactionalWorker.values()].map((worker) =>
        worker.close(),
      ),
      ...[...workers.marketingWorker.values()].map((worker) => worker.close()),
    ]);
  });

  it("starts the production queue service in an external process", async () => {
    await EmailQueueService.init();
    await import("~/server/jobs/mail-outbox-reconciliation-job");
    writeFileSync(process.env.DZ23_EXTERNAL_WORKER_READY_FILE!, "ready\n");
    await new Promise<void>(() => undefined);
  }, 300_000);
});
