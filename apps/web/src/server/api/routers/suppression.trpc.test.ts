import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockSuppressionService } = vi.hoisted(() => ({
  mockDb: {
    teamUser: {
      findMany: vi.fn(),
    },
  },
  mockSuppressionService: {
    addSuppression: vi.fn(),
    removeSuppression: vi.fn(),
    addMultipleSuppressions: vi.fn(),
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
    mockSuppressionService.addSuppression.mockReset();
    mockSuppressionService.removeSuppression.mockReset();
    mockSuppressionService.addMultipleSuppressions.mockReset();
    mockDb.teamUser.findMany.mockResolvedValue([
      {
        teamId: 10,
        userId: 42,
        role: "MEMBER",
        team: { id: 10, name: "Acme" },
      },
    ]);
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
    mockSuppressionService.addSuppression.mockResolvedValue({
      email: "blocked@example.com",
    });

    const caller = createCaller(getContext());
    await expect(
      caller.addSuppression({ email: "blocked@example.com" }),
    ).resolves.toMatchObject({ email: "blocked@example.com" });
    expect(mockSuppressionService.addSuppression).toHaveBeenCalledTimes(1);
  });
});
