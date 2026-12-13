import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "~/server/db";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
  resetRedis,
} from "~/test/integration/helpers";
import { claimRecoverableMailOutbox, stageMailOutbox } from "./mail-outbox";

const run = promisify(execFile);
const describeIntegration = integrationEnabled ? describe : describe.skip;

async function compose(...args: string[]) {
  return run("docker", ["compose", "-f", "../../docker/testing/compose.yml", ...args], {
    cwd: process.cwd(),
    windowsHide: true,
  });
}

describeIntegration("mail outbox cache-loss chaos", () => {
  beforeEach(async () => {
    await resetDatabase();
    await resetRedis();
  });

  afterAll(async () => {
    await compose("up", "-d", "--wait", "redis").catch(() => undefined);
    await closeIntegrationConnections();
  });

  it("keeps a staged intent recoverable when Valkey is stopped", async () => {
    const team = await createTeam({ name: "Valkey Loss Team" });
    const email = await db.email.create({
      data: {
        teamId: team.id,
        from: "sender@example.com",
        to: ["recipient@example.com"],
        subject: "valkey loss",
        text: "durable intent",
      },
    });
    await stageMailOutbox(db, {
      emailId: email.id,
      teamId: team.id,
      region: "us-east-1",
      transactional: true,
      content: { text: "durable intent" },
    });

    await compose("stop", "redis");
    try {
      const durable = await db.mailOutbox.findUniqueOrThrow({ where: { emailId: email.id } });
      expect(durable.status).toBe("PENDING");
      const recovered = await claimRecoverableMailOutbox(db);
      expect(recovered.map(({ emailId }) => emailId)).toEqual([email.id]);
      await expect(db.mailOutbox.count({ where: { emailId: email.id } })).resolves.toBe(1);
    } finally {
      await compose("up", "-d", "--wait", "redis");
    }
  }, 30_000);
});
