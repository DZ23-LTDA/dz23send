import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb } = vi.hoisted(() => ({
  mockDb: {
    $transaction: vi.fn(),
    domain: { findFirst: vi.fn() },
    mxCutoverPlan: {
      findMany: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
      update: vi.fn(),
      findFirst: vi.fn(),
      findFirstOrThrow: vi.fn(),
    },
  },
}));

vi.mock("~/server/db", () => ({ db: mockDb }));
const { mockResolveMx } = vi.hoisted(() => ({ mockResolveMx: vi.fn() }));
vi.mock("node:dns/promises", () => ({ resolveMx: mockResolveMx }));
const { appendAuditLog } = vi.hoisted(() => ({ appendAuditLog: vi.fn() }));
vi.mock("~/server/service/audit-log", () => ({ appendAuditLog }));

import {
  activateMxCutover,
  beginMxCutoverParallel,
  createMxCutoverPlan,
  listMxCutoverPlans,
  inspectMxCutoverPlan,
  rollbackMxCutover,
  verifyMxCutoverPlan,
} from "./mx-cutover-service";

const plan = {
  id: "cmxplan000000000000000001",
  teamId: 42,
  domain: "example.test",
  previousMx: ["old.example.test"],
  candidateMx: ["mx.example.test"],
  state: "PLANNED" as const,
  createdAt: new Date("2026-12-17T00:00:00.000Z"),
  updatedAt: new Date("2026-12-17T00:00:00.000Z"),
};

describe("MX cutover service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.$transaction.mockImplementation(
      async (callback: (tx: typeof mockDb) => unknown) => callback(mockDb),
    );
    mockDb.domain.findFirst.mockResolvedValue({ id: 1 });
    mockDb.mxCutoverPlan.create.mockResolvedValue(plan);
    mockDb.mxCutoverPlan.findMany.mockResolvedValue([plan]);
    mockDb.mxCutoverPlan.findFirst.mockResolvedValue(plan);
    mockDb.mxCutoverPlan.updateMany.mockResolvedValue({ count: 1 });
    mockDb.mxCutoverPlan.update.mockResolvedValue({
      ...plan,
      dnsState: "RESOLVED",
      observedMx: [{ exchange: "mx.example.test", priority: 10 }],
      dnsCheckedAt: new Date("2026-12-17T00:00:00.000Z"),
    });
    mockDb.mxCutoverPlan.findFirstOrThrow.mockResolvedValue(plan);
    mockResolveMx.mockResolvedValue([
      { exchange: "mx.example.test.", priority: 10 },
    ]);
  });

  it("creates and lists a tenant-scoped normalized plan", async () => {
    await expect(
      createMxCutoverPlan(42, {
        domain: "Example.Test.",
        previousMx: ["Old.Example.Test."],
        candidateMx: ["MX.Example.Test"],
      }),
    ).resolves.toMatchObject({ domain: "example.test" });
    expect(mockDb.mxCutoverPlan.create).toHaveBeenCalledWith({
      data: {
        teamId: 42,
        domain: "example.test",
        previousMx: ["old.example.test"],
        candidateMx: ["mx.example.test"],
      },
    });
    await expect(listMxCutoverPlans(42)).resolves.toHaveLength(1);
    expect(mockDb.mxCutoverPlan.findMany).toHaveBeenCalledWith({
      where: { teamId: 42 },
      orderBy: { createdAt: "desc" },
    });
  });

  it("rejects unknown domains and invalid hosts before persistence", async () => {
    mockDb.domain.findFirst.mockResolvedValue(null);
    await expect(
      createMxCutoverPlan(42, {
        domain: "unknown.test",
        previousMx: ["old.example.test"],
        candidateMx: ["mx.example.test"],
      }),
    ).rejects.toThrow("DOMAIN_NOT_FOUND");
    await expect(
      createMxCutoverPlan(42, {
        domain: "example.test",
        previousMx: ["bad..host"],
        candidateMx: ["mx.example.test"],
      }),
    ).rejects.toThrow("INVALID_MX_HOST");
    expect(mockDb.mxCutoverPlan.create).not.toHaveBeenCalled();
  });

  it("enforces the ordered state machine and tenant in every mutation", async () => {
    mockDb.mxCutoverPlan.findFirst
      .mockResolvedValueOnce(plan)
      .mockResolvedValueOnce({
        ...plan,
        state: "PARALLEL",
        dnsState: "RESOLVED",
        observedMx: [{ exchange: "mx.example.test", priority: 10 }],
        dnsCheckedAt: new Date(),
      })
      .mockResolvedValue(plan);
    await beginMxCutoverParallel(42, plan.id);
    await activateMxCutover(42, plan.id);
    await rollbackMxCutover(42, plan.id);
    expect(mockDb.mxCutoverPlan.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: plan.id, teamId: 42, state: { in: ["PLANNED"] } },
      data: { state: "PARALLEL" },
    });
    expect(mockDb.mxCutoverPlan.updateMany).toHaveBeenNthCalledWith(2, {
      where: { id: plan.id, teamId: 42, state: { in: ["PARALLEL"] } },
      data: { state: "ACTIVE" },
    });
    expect(mockDb.mxCutoverPlan.updateMany).toHaveBeenNthCalledWith(3, {
      where: { id: plan.id, teamId: 42, state: { in: ["PARALLEL", "ACTIVE"] } },
      data: { state: "ROLLED_BACK" },
    });
    expect(appendAuditLog).toHaveBeenCalledTimes(3);
    expect(appendAuditLog).toHaveBeenNthCalledWith(
      1,
      mockDb,
      expect.objectContaining({
        teamId: 42,
        action: "MX_CUTOVER_PARALLEL",
        resourceType: "MxCutoverPlan",
        resourceId: plan.id,
        before: expect.objectContaining({ state: "PLANNED" }),
      }),
    );
  });

  it("fails closed when a transition races or targets another tenant", async () => {
    mockDb.mxCutoverPlan.updateMany.mockResolvedValue({ count: 0 });
    await expect(beginMxCutoverParallel(99, plan.id)).rejects.toThrow(
      "INVALID_MX_CUTOVER_TRANSITION",
    );
    expect(mockDb.mxCutoverPlan.updateMany).toHaveBeenCalledWith({
      where: { id: plan.id, teamId: 99, state: { in: ["PLANNED"] } },
      data: { state: "PARALLEL" },
    });
    expect(appendAuditLog).not.toHaveBeenCalled();
  });

  it("audits creation with a tenant-scoped after snapshot", async () => {
    await createMxCutoverPlan(42, {
      domain: "example.test",
      previousMx: ["old.example.test"],
      candidateMx: ["mx.example.test"],
    });
    expect(appendAuditLog).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({
        teamId: 42,
        action: "MX_CUTOVER_PLAN_CREATED",
        resourceId: plan.id,
        after: expect.objectContaining({
          domain: "example.test",
          state: "PLANNED",
        }),
      }),
    );
  });

  it("compares observed DNS MX with the recorded previous and candidate sets", async () => {
    await expect(inspectMxCutoverPlan(42, plan.id)).resolves.toMatchObject({
      status: "RESOLVED",
      observedMx: [{ exchange: "mx.example.test", priority: 10 }],
      previousMatches: false,
      candidateMatches: true,
    });
    expect(mockDb.mxCutoverPlan.findFirst).toHaveBeenCalledWith({
      where: { id: plan.id, teamId: 42 },
    });
  });

  it("does not treat missing DNS MX as a match", async () => {
    mockResolveMx.mockRejectedValue(
      Object.assign(new Error("missing"), { code: "ENOTFOUND" }),
    );
    await expect(inspectMxCutoverPlan(42, plan.id)).resolves.toMatchObject({
      status: "NOT_FOUND",
      observedMx: [],
      previousMatches: false,
      candidateMatches: false,
    });
  });

  it("persists DNS verification before activation can be allowed", async () => {
    await expect(verifyMxCutoverPlan(42, plan.id)).resolves.toMatchObject({
      status: "RESOLVED",
      candidateMatches: true,
      plan: { dnsState: "RESOLVED" },
    });
    expect(mockDb.mxCutoverPlan.update).toHaveBeenCalledWith({
      where: { id: plan.id },
      data: expect.objectContaining({
        dnsState: "RESOLVED",
        observedMx: [{ exchange: "mx.example.test", priority: 10 }],
      }),
    });
    expect(appendAuditLog).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({ action: "MX_CUTOVER_DNS_VERIFIED" }),
    );
  });

  it("fails closed when activation has no matching persisted candidate DNS", async () => {
    await expect(activateMxCutover(42, plan.id)).rejects.toThrow(
      "MX_CUTOVER_DNS_NOT_VERIFIED",
    );
    expect(mockDb.mxCutoverPlan.updateMany).not.toHaveBeenCalled();
  });

  it("fails closed when the persisted DNS verification is stale", async () => {
    mockDb.mxCutoverPlan.findFirst.mockResolvedValue({
      ...plan,
      state: "PARALLEL",
      dnsState: "RESOLVED",
      observedMx: [{ exchange: "mx.example.test", priority: 10 }],
      dnsCheckedAt: new Date(Date.now() - 16 * 60 * 1000),
    });
    await expect(activateMxCutover(42, plan.id)).rejects.toThrow(
      "MX_CUTOVER_DNS_NOT_VERIFIED",
    );
    expect(mockDb.mxCutoverPlan.updateMany).not.toHaveBeenCalled();
  });
});
