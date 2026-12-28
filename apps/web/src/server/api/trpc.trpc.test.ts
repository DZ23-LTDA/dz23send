import { TRPCError } from "@trpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb } = vi.hoisted(() => ({
  mockDb: {
    teamUser: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
    },
    domain: {
      findUnique: vi.fn(),
    },
    campaign: {
      findUnique: vi.fn(),
    },
    contactBook: {
      findUnique: vi.fn(),
    },
    email: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("~/server/db", () => ({
  db: mockDb,
}));

vi.mock("~/server/auth", () => ({
  getServerAuthSession: vi.fn(),
}));

import {
  authedProcedure,
  createCallerFactory,
  createTRPCRouter,
  protectedProcedure,
  teamAdminProcedure,
  teamBillingProcedure,
  teamBillingReadProcedure,
  domainAdminProcedure,
  campaignResourceProcedure,
  contactBookResourceProcedure,
  emailResourceProcedure,
  teamSupportProcedure,
  teamProcedure,
  teamResourceProcedure,
} from "~/server/api/trpc";
import type { TeamResource } from "~/server/team-roles";

const testRouter = createTRPCRouter({
  authedPing: authedProcedure.query(({ ctx }) => ({
    userId: ctx.session.user.id,
  })),
  protectedPing: protectedProcedure.query(({ ctx }) => ({
    userId: ctx.session.user.id,
  })),
  teamPing: teamProcedure.query(({ ctx }) => ({ teamId: ctx.team.id })),
  teamAdminPing: teamAdminProcedure.query(({ ctx }) => ({
    role: ctx.teamUser.role,
  })),
  teamBillingPing: teamBillingProcedure.query(({ ctx }) => ({
    role: ctx.teamUser.role,
  })),
  teamBillingReadPing: teamBillingReadProcedure.query(({ ctx }) => ({
    role: ctx.teamUser.role,
  })),
  teamSupportPing: teamSupportProcedure.query(({ ctx }) => ({
    role: ctx.teamUser.role,
  })),
  domainAdminPing: domainAdminProcedure.query(({ ctx }) => ({
    role: ctx.teamUser.role,
  })),
  campaignWritePing: campaignResourceProcedure("write").query(({ ctx }) => ({
    role: ctx.teamUser.role,
  })),
  contactWritePing: contactBookResourceProcedure("write").query(({ ctx }) => ({
    role: ctx.teamUser.role,
  })),
  emailReadPing: emailResourceProcedure("read").query(({ ctx }) => ({
    role: ctx.teamUser.role,
  })),
});

const createCaller = createCallerFactory(testRouter);

function getContext(session: Record<string, unknown> | null) {
  return {
    db: mockDb,
    session,
    headers: new Headers(),
  } as any;
}

const baseUser = {
  id: 1,
  isBetaUser: true,
  isAdmin: false,
  isWaitlisted: false,
  email: "user@example.com",
};

describe("tRPC middleware procedures", () => {
  beforeEach(() => {
    mockDb.teamUser.findMany.mockReset();
    mockDb.teamUser.findUnique.mockReset();
    mockDb.domain.findUnique.mockReset();
    mockDb.campaign.findUnique.mockReset();
    mockDb.contactBook.findUnique.mockReset();
    mockDb.email.findUnique.mockReset();
  });

  it("blocks authed procedure without session", async () => {
    const caller = createCaller(getContext(null));
    await expect(caller.authedPing()).rejects.toBeInstanceOf(TRPCError);
    await expect(caller.authedPing()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("blocks protected procedure for waitlisted users", async () => {
    const caller = createCaller(
      getContext({
        user: { ...baseUser, isWaitlisted: true },
      }),
    );

    await expect(caller.protectedPing()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("loads team context for team procedure", async () => {
    mockDb.teamUser.findMany.mockResolvedValue([
      {
        teamId: 10,
        userId: 1,
        role: "ADMIN",
        team: { id: 10, name: "Acme" },
      },
    ]);

    const caller = createCaller(
      getContext({
        user: baseUser,
      }),
    );

    await expect(caller.teamPing()).resolves.toEqual({ teamId: 10 });
  });

  it("blocks team admin procedure for non-admin team users", async () => {
    mockDb.teamUser.findMany.mockResolvedValue([
      {
        teamId: 10,
        userId: 1,
        role: "MEMBER",
        team: { id: 10, name: "Acme" },
      },
    ]);

    const caller = createCaller(
      getContext({
        user: baseUser,
      }),
    );

    await expect(caller.teamAdminPing()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("allows Billing to read billing data but blocks Member", async () => {
    mockDb.teamUser.findMany.mockResolvedValue([
      {
        teamId: 10,
        userId: 1,
        role: "BILLING",
        team: { id: 10, name: "Acme" },
      },
    ]);

    const billingCaller = createCaller(getContext({ user: baseUser }));
    await expect(billingCaller.teamBillingReadPing()).resolves.toEqual({
      role: "BILLING",
    });

    mockDb.teamUser.findMany.mockResolvedValue([
      {
        teamId: 10,
        userId: 1,
        role: "MEMBER",
        team: { id: 10, name: "Acme" },
      },
    ]);

    const memberCaller = createCaller(getContext({ user: baseUser }));
    await expect(memberCaller.teamBillingReadPing()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("allows the owner role through the team admin boundary", async () => {
    mockDb.teamUser.findMany.mockResolvedValue([
      {
        teamId: 10,
        userId: 1,
        role: "OWNER",
        team: { id: 10, name: "Acme" },
      },
    ]);

    const caller = createCaller(getContext({ user: baseUser }));

    await expect(caller.teamAdminPing()).resolves.toEqual({ role: "OWNER" });
  });

  it("allows Billing and denies Member at the billing boundary", async () => {
    mockDb.teamUser.findMany.mockResolvedValue([
      {
        teamId: 10,
        userId: 1,
        role: "BILLING",
        team: { id: 10, name: "Acme" },
      },
    ]);

    const billingCaller = createCaller(getContext({ user: baseUser }));
    await expect(billingCaller.teamBillingPing()).resolves.toEqual({
      role: "BILLING",
    });

    mockDb.teamUser.findMany.mockResolvedValue([
      {
        teamId: 10,
        userId: 1,
        role: "MEMBER",
        team: { id: 10, name: "Acme" },
      },
    ]);
    const memberCaller = createCaller(getContext({ user: baseUser }));
    await expect(memberCaller.teamBillingPing()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("allows Support only at the support-read boundary", async () => {
    mockDb.teamUser.findMany.mockResolvedValue([
      {
        teamId: 10,
        userId: 1,
        role: "SUPPORT",
        team: { id: 10, name: "Acme" },
      },
    ]);

    const caller = createCaller(getContext({ user: baseUser }));
    await expect(caller.teamSupportPing()).resolves.toEqual({
      role: "SUPPORT",
    });
  });

  it("blocks Member from changing domain configuration", async () => {
    mockDb.teamUser.findMany.mockResolvedValue([
      {
        teamId: 10,
        userId: 1,
        role: "MEMBER",
        team: { id: 10, name: "Acme" },
      },
    ]);
    mockDb.domain.findUnique.mockResolvedValue({ id: 55, teamId: 10 });

    const caller = createCaller(getContext({ user: baseUser }));
    await expect(caller.domainAdminPing({ id: 55 })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("blocks Support from mutating a campaign", async () => {
    mockDb.teamUser.findMany.mockResolvedValue([
      {
        teamId: 10,
        userId: 1,
        role: "SUPPORT",
        team: { id: 10, name: "Acme" },
      },
    ]);
    mockDb.campaign.findUnique.mockResolvedValue({
      id: "campaign-1",
      teamId: 10,
    });

    const caller = createCaller(getContext({ user: baseUser }));
    await expect(
      caller.campaignWritePing({ campaignId: "campaign-1" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("blocks Support from mutating a contact book", async () => {
    mockDb.teamUser.findMany.mockResolvedValue([
      {
        teamId: 10,
        userId: 1,
        role: "SUPPORT",
        team: { id: 10, name: "Acme" },
      },
    ]);
    mockDb.contactBook.findUnique.mockResolvedValue({
      id: "contact-book-1",
      teamId: 10,
    });

    const caller = createCaller(getContext({ user: baseUser }));
    await expect(
      caller.contactWritePing({ contactBookId: "contact-book-1" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("blocks Support from reading tenant email data", async () => {
    mockDb.teamUser.findMany.mockResolvedValue([
      {
        teamId: 10,
        userId: 1,
        role: "SUPPORT",
        team: { id: 10, name: "Acme" },
      },
    ]);
    mockDb.email.findUnique.mockResolvedValue({
      id: "email-1",
      teamId: 10,
    });

    const caller = createCaller(getContext({ user: baseUser }));
    await expect(caller.emailReadPing({ id: "email-1" })).rejects.toMatchObject(
      { code: "UNAUTHORIZED" },
    );
  });

  it("fails team procedure when user has no team", async () => {
    mockDb.teamUser.findMany.mockResolvedValue([]);

    const caller = createCaller(
      getContext({
        user: baseUser,
      }),
    );

    await expect(caller.teamPing()).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("requires an explicit selection when the user belongs to multiple teams", async () => {
    mockDb.teamUser.findMany.mockResolvedValue([
      { teamId: 10, userId: 1, role: "ADMIN", team: { id: 10, name: "Acme" } },
      { teamId: 20, userId: 1, role: "MEMBER", team: { id: 20, name: "Beta" } },
    ]);

    const caller = createCaller(getContext({ user: baseUser }));

    await expect(caller.teamPing()).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message: "TEAM_SELECTION_REQUIRED",
    });
  });

  it("rejects an active team selector that is not the user's membership", async () => {
    mockDb.teamUser.findUnique.mockResolvedValue(null);

    const caller = createCaller({
      ...getContext({ user: baseUser }),
      activeTeamId: 20,
    } as any);

    await expect(caller.teamPing()).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Team not found",
    });
    expect(mockDb.teamUser.findUnique).toHaveBeenCalledWith({
      where: { teamId_userId: { teamId: 20, userId: 1 } },
      include: { team: true },
    });
  });

  it("enforces the complete role/resource/action matrix through tenant middleware", async () => {
    const resources: TeamResource[] = [
      "TEAM_ADMIN",
      "BILLING",
      "API_KEYS",
      "AUDIT_LOG",
      "SUPPORT",
      "SEND",
      "FORWARD",
      "MAILBOX",
      "TEMPLATES",
      "DASHBOARD",
      "CONTACTS",
    ];
    const actions = ["read", "write", "manage"] as const;
    const roles = ["OWNER", "ADMIN", "MEMBER", "BILLING", "SUPPORT"] as const;
    const memberExpected: Record<
      TeamResource,
      Record<(typeof actions)[number], boolean>
    > = {
      TEAM_ADMIN: { read: false, write: false, manage: false },
      BILLING: { read: false, write: false, manage: false },
      API_KEYS: { read: false, write: false, manage: false },
      AUDIT_LOG: { read: false, write: false, manage: false },
      SUPPORT: { read: false, write: false, manage: false },
      SEND: { read: true, write: true, manage: false },
      FORWARD: { read: true, write: true, manage: false },
      MAILBOX: { read: true, write: true, manage: false },
      TEMPLATES: { read: true, write: true, manage: false },
      DASHBOARD: { read: true, write: true, manage: false },
      CONTACTS: { read: true, write: true, manage: false },
    };

    for (const role of roles) {
      for (const resource of resources) {
        for (const action of actions) {
          mockDb.teamUser.findMany.mockResolvedValue([
            {
              teamId: 10,
              userId: 1,
              role,
              team: { id: 10, name: "Acme" },
            },
          ]);

          const matrixRouter = createTRPCRouter({
            ping: teamResourceProcedure(resource, action).query(({ ctx }) => ({
              role: ctx.teamUser.role,
            })),
          });
          const matrixCaller = createCallerFactory(matrixRouter)(
            getContext({ user: baseUser }),
          );
          const expected =
            role === "OWNER" || role === "ADMIN"
              ? true
              : role === "MEMBER"
                ? memberExpected[resource][action]
                : role === "SUPPORT"
                  ? resource === "SUPPORT" && action === "read"
                  : (resource === "BILLING" &&
                      (action === "read" || action === "write")) ||
                    (resource === "DASHBOARD" && action === "read");

          if (expected) {
            await expect(matrixCaller.ping()).resolves.toEqual({ role });
          } else {
            await expect(matrixCaller.ping()).rejects.toMatchObject({
              code: "UNAUTHORIZED",
            });
          }
        }
      }
    }
  });
});
