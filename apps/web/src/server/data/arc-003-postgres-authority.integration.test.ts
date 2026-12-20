import { spawnSync } from "node:child_process";
import { DomainStatus, ProductModule } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { env } from "~/env";
import { db } from "~/server/db";
import { stageMailOutbox } from "~/server/mail/mail-outbox";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
  resetRedis,
} from "~/test/integration/helpers";

const describeIntegration =
  integrationEnabled && process.env.RUN_ARC_003 === "true"
    ? describe
    : describe.skip;

function redisContainerId() {
  const port = new URL(env.REDIS_URL).port || "6379";
  const result = spawnSync(
    "docker",
    ["ps", "--filter", `publish=${port}`, "--format", "{{.ID}}"],
    { encoding: "utf8", windowsHide: true },
  );
  if (result.status !== 0 || !result.stdout.trim()) {
    throw new Error(`No running Valkey container publishes port ${port}`);
  }
  return result.stdout.trim().split(/\s+/)[0]!;
}

function docker(action: "stop" | "start", containerId: string) {
  const result = spawnSync("docker", [action, containerId], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.status !== 0) {
    throw new Error(
      `docker ${action} failed: ${result.stderr || result.status}`,
    );
  }
}

function flushValkey(containerId: string) {
  const result = spawnSync(
    "docker",
    ["exec", containerId, "redis-cli", "FLUSHDB"],
    { encoding: "utf8", windowsHide: true },
  );
  if (result.status !== 0 || result.stdout.trim() !== "OK") {
    throw new Error(`valkey FLUSHDB failed: ${result.stderr || result.stdout}`);
  }
}

describeIntegration("Postgres business authority", () => {
  beforeEach(async () => {
    await resetDatabase();
    await resetRedis();
  });

  afterAll(async () => closeIntegrationConnections());

  it("retains canonical entity, outbox, event, and ledger state while Valkey is stopped", async () => {
    const team = await createTeam({ name: "ARC-003 authority fixture" });
    const domain = await db.domain.create({
      data: {
        name: "arc003.example.test",
        teamId: team.id,
        status: DomainStatus.SUCCESS,
        publicKey: "arc003-public-key",
        region: "arc003-fixture",
      },
    });
    const email = await db.email.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        from: "sender@arc003.example.test",
        to: ["recipient@arc003.example.test"],
        subject: "Postgres authority",
        text: "The database is the durable source of truth.",
      },
    });
    await stageMailOutbox(db, {
      emailId: email.id,
      teamId: team.id,
      region: "arc003-fixture",
      transactional: true,
      content: { text: "The database is the durable source of truth." },
    });
    await db.outboxEvent.create({
      data: {
        teamId: team.id,
        idempotencyKey: "arc003-event-1",
        kind: "arc003.fixture",
        payload: { emailId: email.id },
      },
    });
    await db.billingLedgerEntry.create({
      data: {
        teamId: team.id,
        source: "arc003-fixture",
        sourceId: "payment-1",
        kind: "CONFIRMED",
        idempotencyKey: "arc003-ledger-1",
        amountCents: 1500,
        currency: "BRL",
        metadata: { module: ProductModule.SEND },
      },
    });

    const containerId = redisContainerId();
    flushValkey(containerId);
    docker("stop", containerId);
    try {
      await expect(
        db.team.findUnique({ where: { id: team.id } }),
      ).resolves.toMatchObject({
        name: "ARC-003 authority fixture",
      });
      await expect(
        db.email.findUnique({ where: { id: email.id } }),
      ).resolves.toMatchObject({
        subject: "Postgres authority",
      });
      await expect(
        db.domain.findUnique({ where: { id: domain.id } }),
      ).resolves.toMatchObject({
        name: "arc003.example.test",
        teamId: team.id,
      });
      await expect(
        db.mailOutbox.findUnique({ where: { emailId: email.id } }),
      ).resolves.toMatchObject({ status: "PENDING", teamId: team.id });
      await expect(
        db.outboxEvent.findUnique({
          where: {
            teamId_idempotencyKey: {
              teamId: team.id,
              idempotencyKey: "arc003-event-1",
            },
          },
        }),
      ).resolves.toMatchObject({ kind: "arc003.fixture", teamId: team.id });
      await expect(
        db.billingLedgerEntry.findUnique({
          where: {
            teamId_idempotencyKey: {
              teamId: team.id,
              idempotencyKey: "arc003-ledger-1",
            },
          },
        }),
      ).resolves.toMatchObject({
        amountCents: 1500,
        currency: "BRL",
        teamId: team.id,
      });
    } finally {
      docker("start", containerId);
    }
  });
});
