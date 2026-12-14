import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { DomainStatus } from "@prisma/client";
import { db } from "~/server/db";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
  resetRedis,
} from "~/test/integration/helpers";
import {
  commitEmailQuota,
  releaseEmailQuota,
  reserveEmailQuota,
  settleEmailQuota,
} from "./email-quota-reservation";

const describeIntegration = integrationEnabled ? describe : describe.skip;

describeIntegration("email quota reservation", () => {
  let teamId: number;
  let domainId: number;
  const date = "2026-12-13";

  beforeEach(async () => {
    await resetDatabase();
    await resetRedis();
    const team = await createTeam({ name: "Quota reservation team", freePlanAllowed: true });
    teamId = team.id;
    const domain = await db.domain.create({
      data: {
        name: "quota.example.test",
        teamId,
        status: DomainStatus.SUCCESS,
        publicKey: "quota-reservation-key",
        region: "us-east-1",
      },
    });
    domainId = domain.id;
  });

  afterAll(async () => {
    await closeIntegrationConnections();
  });

  async function createEmail(subject: string) {
    return db.email.create({
      data: {
        teamId,
        domainId,
        from: "sender@quota.example.test",
        to: ["recipient@example.test"],
        subject,
        text: subject,
      },
    });
  }

  it("serializes concurrent reservations across domains and keeps one claim", async () => {
    const first = await createEmail("first");
    const second = await createEmail("second");
    const [firstResult, secondResult] = await Promise.all([
      reserveEmailQuota({
        emailId: first.id,
        teamId,
        domainId,
        date,
        type: "TRANSACTIONAL",
        units: 1,
        limit: 1,
      }),
      reserveEmailQuota({
        emailId: second.id,
        teamId,
        domainId,
        date,
        type: "TRANSACTIONAL",
        units: 1,
        limit: 1,
      }),
    ]);

    expect([firstResult.reserved, secondResult.reserved].filter(Boolean)).toHaveLength(1);
    await expect(db.emailQuotaReservation.count({ where: { teamId, status: "RESERVED" } })).resolves.toBe(1);
  });

  it("reuses the same email claim and commits it into daily sent usage", async () => {
    const email = await createEmail("idempotent");
    const input = {
      emailId: email.id,
      teamId,
      domainId,
      date,
      type: "TRANSACTIONAL" as const,
      units: 1,
      limit: 1,
    };
    await expect(reserveEmailQuota(input)).resolves.toMatchObject({ reserved: true, reused: false });
    await expect(reserveEmailQuota(input)).resolves.toMatchObject({ reserved: true, reused: true });
    await commitEmailQuota(email.id);

    await expect(db.emailQuotaReservation.findUniqueOrThrow({ where: { emailId: email.id } })).resolves.toMatchObject({
      status: "COMMITTED",
      units: 1,
    });
    await expect(db.dailyEmailUsage.count({ where: { teamId, date, type: "TRANSACTIONAL" } })).resolves.toBe(0);
    await settleEmailQuota(email.id);
    await expect(db.dailyEmailUsage.findUniqueOrThrow({
      where: { teamId_domainId_date_type: { teamId, domainId, date, type: "TRANSACTIONAL" } },
    })).resolves.toMatchObject({ sent: 1 });
    await expect(db.emailQuotaReservation.findUniqueOrThrow({ where: { emailId: email.id } })).resolves.toMatchObject({
      status: "SETTLED",
    });
  });

  it("releases a pre-submission claim without incrementing sent usage", async () => {
    const email = await createEmail("released");
    await reserveEmailQuota({
      emailId: email.id,
      teamId,
      domainId,
      date,
      type: "TRANSACTIONAL",
      units: 1,
      limit: 1,
    });
    await releaseEmailQuota(email.id);

    await expect(db.emailQuotaReservation.findUniqueOrThrow({ where: { emailId: email.id } })).resolves.toMatchObject({ status: "RELEASED" });
    await expect(db.dailyEmailUsage.count({ where: { teamId, date, type: "TRANSACTIONAL" } })).resolves.toBe(0);
  });
});
