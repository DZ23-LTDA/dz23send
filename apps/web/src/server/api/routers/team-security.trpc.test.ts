import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockSendTeamInviteEmail } = vi.hoisted(() => ({
  mockDb: {
    team: {
      findMany: vi.fn(),
    },
    teamUser: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
    },
    teamInvite: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    session: {
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(),
  },
  mockSendTeamInviteEmail: vi.fn(),
}));

vi.mock("~/server/db", () => ({
  db: mockDb,
}));

vi.mock("~/server/redis", () => ({
  getRedis: () => ({ del: vi.fn().mockResolvedValue(1) }),
  redisKey: (key: string) => `test:${key}`,
}));

vi.mock("~/server/auth", () => ({
  getServerAuthSession: vi.fn(),
}));

vi.mock("~/server/mailer", () => ({
  sendMail: vi.fn(),
  sendTeamInviteEmail: mockSendTeamInviteEmail,
}));

vi.mock("~/server/service/webhook-service", () => ({}));

import { createCallerFactory } from "~/server/api/trpc";
import { teamRouter } from "~/server/api/routers/team";

const createCaller = createCallerFactory(teamRouter);

function getContext(activeTeamId: number | null = 1) {
  return {
    db: mockDb,
    headers: new Headers(),
    activeTeamId,
    session: {
      user: {
        id: 1,
        email: "admin@example.com",
        isWaitlisted: false,
        isAdmin: false,
        isBetaUser: true,
      },
    },
  } as any;
}

describe("teamRouter.resendTeamInvite authorization", () => {
  beforeEach(() => {
    mockDb.team.findMany.mockReset();
    mockDb.teamUser.findFirst.mockReset();
    mockDb.teamUser.findUnique.mockReset();
    mockDb.teamUser.findMany.mockReset();
    mockDb.teamUser.count.mockReset();
    mockDb.teamUser.update.mockReset();
    mockDb.teamInvite.findFirst.mockReset();
    mockDb.teamInvite.findMany.mockReset();
    mockDb.session.deleteMany.mockReset();
    mockDb.$transaction.mockReset();
    mockSendTeamInviteEmail.mockReset();

    const membership = {
      teamId: 1,
      userId: 1,
      role: "ADMIN",
      team: { id: 1, name: "Team One" },
    };
    mockDb.teamUser.findUnique.mockResolvedValue(membership);
    mockDb.teamUser.findMany.mockResolvedValue([membership]);
    mockDb.$transaction.mockImplementation(
      async (callback: (tx: unknown) => unknown) => callback(mockDb),
    );
  });

  it("returns an explicit safe team DTO and hides billing data from members", async () => {
    mockDb.team.findMany.mockResolvedValue([
      {
        id: 1,
        name: "Team One",
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        updatedAt: new Date("2026-01-02T00:00:00.000Z"),
        plan: "FREE",
        isActive: true,
        isBlocked: false,
        freePlanAllowed: true,
        sendingPausedAt: null,
        billingEmail: "billing@example.com",
        teamUsers: [{ role: "MEMBER" }],
      },
    ]);

    await expect(createCaller(getContext()).getTeams()).resolves.toEqual([
      expect.objectContaining({
        id: 1,
        name: "Team One",
        role: "MEMBER",
        selected: true,
      }),
    ]);

    const result = await createCaller(getContext()).getTeams();
    expect(result[0]).not.toHaveProperty("billingEmail");
    expect(result[0]).not.toHaveProperty("stripeCustomerId");
    expect(result[0]).not.toHaveProperty("sesTenantId");
    expect(mockDb.team.findMany).toHaveBeenCalledWith({
      where: { teamUsers: { some: { userId: 1 } } },
      select: {
        id: true,
        name: true,
        createdAt: true,
        updatedAt: true,
        plan: true,
        isActive: true,
        isBlocked: true,
        freePlanAllowed: true,
        sendingPausedAt: true,
        billingEmail: true,
        teamUsers: {
          where: { userId: 1 },
          select: { role: true },
        },
      },
    });
  });

  it("exposes billing email only to a billing-capable role", async () => {
    mockDb.team.findMany.mockResolvedValue([
      {
        id: 1,
        name: "Team One",
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        updatedAt: new Date("2026-01-02T00:00:00.000Z"),
        plan: "FREE",
        isActive: true,
        isBlocked: false,
        freePlanAllowed: true,
        sendingPausedAt: null,
        billingEmail: "billing@example.com",
        teamUsers: [{ role: "BILLING" }],
      },
    ]);

    await expect(createCaller(getContext()).getTeams()).resolves.toEqual([
      expect.objectContaining({
        billingEmail: "billing@example.com",
        role: "BILLING",
      }),
    ]);
  });

  it("returns only the public invite DTO", async () => {
    const createdAt = new Date("2026-01-03T00:00:00.000Z");
    const updatedAt = new Date("2026-01-04T00:00:00.000Z");
    mockDb.teamInvite.findMany.mockResolvedValue([
      {
        id: "invite_1",
        email: "member@example.com",
        role: "MEMBER",
        createdAt,
        updatedAt,
      },
    ]);

    await expect(createCaller(getContext()).getTeamInvites()).resolves.toEqual([
      {
        id: "invite_1",
        email: "member@example.com",
        role: "MEMBER",
        createdAt,
        updatedAt,
      },
    ]);

    expect(mockDb.teamInvite.findMany).toHaveBeenCalledWith({
      where: { teamId: 1 },
      select: {
        id: true,
        email: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  });

  it("does not resend invites that belong to another team", async () => {
    mockDb.teamInvite.findFirst.mockResolvedValue(null);

    const caller = createCaller(getContext());

    await expect(
      caller.resendTeamInvite({ inviteId: "invite_team_2" }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Invite not found",
    });

    expect(mockDb.teamInvite.findFirst).toHaveBeenCalledWith({
      where: {
        teamId: 1,
        id: {
          equals: "invite_team_2",
        },
      },
    });

    expect(mockSendTeamInviteEmail).not.toHaveBeenCalled();
    expect(mockDb.teamUser.findUnique).toHaveBeenCalledWith({
      where: { teamId_userId: { teamId: 1, userId: 1 } },
      include: { team: true },
    });
    expect(mockDb.teamUser.findMany).not.toHaveBeenCalled();
  });

  it("rejects an active team that is not an authenticated membership", async () => {
    mockDb.teamUser.findUnique.mockResolvedValue(null);

    const caller = createCaller(getContext(2));

    await expect(
      caller.resendTeamInvite({ inviteId: "invite_team_2" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "Team not found" });

    expect(mockDb.teamInvite.findFirst).not.toHaveBeenCalled();
  });

  it("requires explicit selection when the compatibility fallback finds multiple memberships", async () => {
    mockDb.teamUser.findMany.mockResolvedValue([
      {
        teamId: 1,
        userId: 1,
        role: "ADMIN",
        team: { id: 1, name: "Team One" },
      },
      {
        teamId: 2,
        userId: 1,
        role: "MEMBER",
        team: { id: 2, name: "Team Two" },
      },
    ]);

    const caller = createCaller(getContext(null));

    await expect(
      caller.resendTeamInvite({ inviteId: "invite_team_2" }),
    ).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message: "TEAM_SELECTION_REQUIRED",
    });

    expect(mockDb.teamInvite.findFirst).not.toHaveBeenCalled();
  });

  it("allows only tenant admins to list an explicit user DTO", async () => {
    mockDb.teamUser.findMany.mockResolvedValue([
      {
        teamId: 1,
        userId: 1,
        role: "ADMIN",
        user: {
          id: 1,
          name: "Admin",
          email: "admin@example.com",
          image: null,
          createdAt: new Date("2026-01-01T00:00:00.000Z"),
        },
      },
    ]);

    await expect(createCaller(getContext()).getTeamUsers()).resolves.toEqual([
      expect.objectContaining({ userId: 1, role: "ADMIN" }),
    ]);
    expect(mockDb.teamUser.findMany).toHaveBeenCalledWith({
      where: { teamId: 1 },
      select: {
        teamId: true,
        userId: true,
        role: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            image: true,
            createdAt: true,
          },
        },
      },
    });

    mockDb.teamUser.findUnique.mockResolvedValue({
      teamId: 1,
      userId: 1,
      role: "MEMBER",
      team: { id: 1, name: "Team One" },
    });
    mockDb.teamUser.findMany.mockClear();

    await expect(
      createCaller(getContext()).getTeamUsers(),
    ).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect(mockDb.teamUser.findMany).not.toHaveBeenCalled();
  });

  it("blocks members from listing tenant invites", async () => {
    mockDb.teamUser.findUnique.mockResolvedValue({
      teamId: 1,
      userId: 1,
      role: "MEMBER",
      team: { id: 1, name: "Team One" },
    });

    const caller = createCaller(getContext());
    await expect(caller.getTeamInvites()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect(mockDb.teamInvite.findMany).not.toHaveBeenCalled();
  });

  it("revokes every active session when a tenant role changes", async () => {
    mockDb.teamUser.findUnique
      .mockResolvedValueOnce({
        teamId: 1,
        userId: 1,
        role: "ADMIN",
        team: { id: 1, name: "Team One" },
      })
      .mockResolvedValueOnce({
        teamId: 1,
        userId: 7,
        role: "MEMBER",
        team: { id: 1, name: "Team One" },
      });
    mockDb.teamUser.count.mockResolvedValue(2);
    mockDb.teamUser.update.mockResolvedValue({
      teamId: 1,
      userId: 7,
      role: "ADMIN",
    });

    await expect(
      createCaller(getContext()).updateTeamUserRole({
        userId: "7",
        role: "ADMIN",
      }),
    ).resolves.toMatchObject({ userId: 7, role: "ADMIN" });

    expect(mockDb.teamUser.update).toHaveBeenCalledWith({
      where: { teamId_userId: { teamId: 1, userId: 7 } },
      data: { role: "ADMIN" },
    });
    expect(mockDb.session.deleteMany).toHaveBeenCalledWith({
      where: { userId: 7 },
    });
  });
});
