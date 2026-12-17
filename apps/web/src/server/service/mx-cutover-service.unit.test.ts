import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb } = vi.hoisted(() => ({
  mockDb: {
    $transaction: vi.fn(),
    domain: { findFirst: vi.fn() },
    mxCutoverPlan: {
      findMany: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
      findFirst: vi.fn(),
      findFirstOrThrow: vi.fn(),
    },
  },
}));

vi.mock("~/server/db", () => ({ db: mockDb }));
const { appendAuditLog } = vi.hoisted(() => ({ appendAuditLog: vi.fn() }));
vi.mock("~/server/service/audit-log", () => ({ appendAuditLog }));

import {
  activateMxCutover,
  beginMxCutoverParallel,
  createMxCutoverPlan,
  listMxCutoverPlans,
  rollbackMxCutover,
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
    mockDb.mxCutoverPlan.findFirstOrThrow.mockResolvedValue(plan);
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
});
