import { MxCutoverState, DomainStatus } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { mockResolveMx } = vi.hoisted(() => ({
  mockResolveMx: vi.fn(),
}));

vi.mock("node:dns/promises", () => ({ resolveMx: mockResolveMx }));

import { db } from "~/server/db";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
  resetRedis,
} from "~/test/integration/helpers";
import { createTeam } from "~/test/factories/core";
import {
  activateMxCutover,
  beginMxCutoverParallel,
  createMxCutoverPlan,
  verifyMxCutoverPlan,
} from "./mx-cutover-service";

const describeIntegration = integrationEnabled ? describe : describe.skip;

describeIntegration("persisted MX cutover verification", () => {
  let teamId: number;
  let planId: string;

  beforeEach(async () => {
    await resetDatabase();
    await resetRedis();
    const team = await createTeam({ name: "MX cutover integration team" });
    teamId = team.id;
    await db.domain.create({
      data: {
        name: "cutover.example.test",
        teamId,
        status: DomainStatus.SUCCESS,
        publicKey: "cutover-public-key",
        region: "us-east-1",
      },
    });
    const plan = await createMxCutoverPlan(teamId, {
      domain: "cutover.example.test",
      previousMx: ["old.example.test"],
      candidateMx: ["mx.dz23.test"],
    });
    planId = plan.id;
    mockResolveMx.mockResolvedValue([
      { exchange: "old.example.test.", priority: 10 },
    ]);
  });

  afterAll(async () => {
    await closeIntegrationConnections();
  });

  it("persists a non-matching observation and refuses activation", async () => {
    const verification = await verifyMxCutoverPlan(teamId, planId);
    expect(verification).toMatchObject({
      status: "RESOLVED",
      previousMatches: true,
      candidateMatches: false,
    });

    await beginMxCutoverParallel(teamId, planId);
    await expect(activateMxCutover(teamId, planId)).rejects.toThrow(
      "MX_CUTOVER_DNS_NOT_VERIFIED",
    );

    await expect(
      db.mxCutoverPlan.findUniqueOrThrow({ where: { id: planId } }),
    ).resolves.toMatchObject({
      state: MxCutoverState.PARALLEL,
      dnsState: "RESOLVED",
      observedMx: [{ exchange: "old.example.test", priority: 10 }],
    });
  }, 15_000);

  it("persists candidate verification and activates exactly once", async () => {
    mockResolveMx.mockResolvedValue([
      { exchange: "mx.dz23.test.", priority: 10 },
    ]);
    const verification = await verifyMxCutoverPlan(teamId, planId);
    expect(verification.candidateMatches).toBe(true);

    await beginMxCutoverParallel(teamId, planId);
    const active = await activateMxCutover(teamId, planId);
    expect(active.state).toBe(MxCutoverState.ACTIVE);
    await expect(activateMxCutover(teamId, planId)).rejects.toThrow(
      "MX_CUTOVER_DNS_NOT_VERIFIED",
    );

    const auditRows = await db.auditLog.findMany({
      where: { teamId, resourceId: planId },
      orderBy: { sequence: "asc" },
      select: { action: true, before: true, after: true },
    });
    expect(auditRows.map((row) => row.action)).toEqual([
      "MX_CUTOVER_PLAN_CREATED",
      "MX_CUTOVER_DNS_VERIFIED",
      "MX_CUTOVER_PARALLEL",
      "MX_CUTOVER_ACTIVE",
    ]);
    expect(auditRows.at(-1)?.after).toMatchObject({ state: "ACTIVE" });
  }, 15_000);
});
