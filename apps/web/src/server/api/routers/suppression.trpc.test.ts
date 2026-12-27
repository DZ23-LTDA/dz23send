import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockSuppressionService } = vi.hoisted(() => ({
  mockDb: {
    teamUser: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
  },
  mockSuppressionService: {
    addSuppression: vi.fn(),
    removeSuppression: vi.fn(),
    addMultipleSuppressions: vi.fn(),
    getSuppressionList: vi.fn(),
    getSuppressionStats: vi.fn(),
  },
}));

vi.mock("~/server/db", () => ({ db: mockDb }));
vi.mock("~/server/auth", () => ({ getServerAuthSession: vi.fn() }));
vi.mock("~/server/service/suppression-service", () => ({
  SuppressionService: mockSuppressionService,
}));

import { createCallerFactory } from "~/server/api/trpc";
import { suppressionRouter } from "~/server/api/routers/suppression";

const createCaller = createCallerFactory(suppressionRouter);

function getContext() {
  return {
    db: mockDb,
    headers: new Headers(),
    activeTeamId: 10,
    session: {
      user: {
        id: 42,
        email: "member@example.com",
        isWaitlisted: false,
        isAdmin: false,
        isBetaUser: true,
      },
    },
  } as any;
}

describe("suppressionRouter authorization", () => {
  beforeEach(() => {
    mockDb.teamUser.findMany.mockReset();
    mockDb.teamUser.findUnique.mockReset();
    mockSuppressionService.addSuppression.mockReset();
    mockSuppressionService.removeSuppression.mockReset();
    mockSuppressionService.addMultipleSuppressions.mockReset();
    mockSuppressionService.getSuppressionList.mockReset();
    mockSuppressionService.getSuppressionStats.mockReset();
    mockDb.teamUser.findMany.mockResolvedValue([
      {
        teamId: 10,
        userId: 42,
        role: "MEMBER",
        team: { id: 10, name: "Acme" },
      },
    ]);
    mockDb.teamUser.findUnique.mockResolvedValue({
      teamId: 10,
      userId: 42,
      role: "MEMBER",
      team: { id: 10, name: "Acme" },
    });
  });

  it("rejects manual suppression changes for Member", async () => {
    const caller = createCaller(getContext());

    await expect(
      caller.addSuppression({ email: "blocked@example.com" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(mockSuppressionService.addSuppression).not.toHaveBeenCalled();
  });

  it("allows an Admin to add a suppression", async () => {
    mockDb.teamUser.findMany.mockResolvedValue([
      {
        teamId: 10,
        userId: 42,
        role: "ADMIN",
        team: { id: 10, name: "Acme" },
      },
    ]);
    mockDb.teamUser.findUnique.mockResolvedValue({
      teamId: 10,
      userId: 42,
      role: "ADMIN",
      team: { id: 10, name: "Acme" },
    });
    mockSuppressionService.addSuppression.mockResolvedValue({
      email: "blocked@example.com",
    });

    const caller = createCaller(getContext());
    await expect(
      caller.addSuppression({ email: "blocked@example.com" }),
    ).resolves.toMatchObject({ email: "blocked@example.com" });
    expect(mockSuppressionService.addSuppression).toHaveBeenCalledTimes(1);
  });

  it("allows a Member with SEND read access to read suppression data", async () => {
    mockSuppressionService.getSuppressionList.mockResolvedValue({
      suppressions: [],
      total: 0,
    });
    mockSuppressionService.getSuppressionStats.mockResolvedValue({
      total: 0,
    });

    const caller = createCaller(getContext());

    await expect(
      caller.getSuppressions({ page: 1, limit: 20 }),
    ).resolves.toMatchObject({
      suppressions: [],
      pagination: { totalCount: 0 },
    });
    await expect(caller.getSuppressionStats()).resolves.toEqual({ total: 0 });
    expect(mockSuppressionService.getSuppressionList).toHaveBeenCalledTimes(1);
    expect(mockSuppressionService.getSuppressionStats).toHaveBeenCalledTimes(1);
  });

  it("blocks billing members from reading suppression data", async () => {
    mockDb.teamUser.findUnique.mockResolvedValue({
      teamId: 10,
      userId: 42,
      role: "BILLING",
      team: { id: 10, name: "Acme" },
    });

    const caller = createCaller(getContext());

    await expect(
      caller.getSuppressions({ page: 1, limit: 20 }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(caller.getSuppressionStats()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect(mockSuppressionService.getSuppressionList).not.toHaveBeenCalled();
    expect(mockSuppressionService.getSuppressionStats).not.toHaveBeenCalled();
  });
});
