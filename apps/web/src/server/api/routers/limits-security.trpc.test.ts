import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockLimitService } = vi.hoisted(() => ({
  mockDb: { teamUser: { findUnique: vi.fn() } },
  mockLimitService: {
    checkContactBookLimit: vi.fn(),
    checkDomainLimit: vi.fn(),
    checkTeamMemberLimit: vi.fn(),
    checkWebhookLimit: vi.fn(),
  },
}));

vi.mock("~/server/db", () => ({ db: mockDb }));
vi.mock("~/server/auth", () => ({ getServerAuthSession: vi.fn() }));
vi.mock("~/server/service/limit-service", () => ({
  LimitService: mockLimitService,
}));

import { createCallerFactory } from "~/server/api/trpc";
import { limitsRouter } from "./limits";
import { LimitReason } from "~/lib/constants/plans";

const createCaller = createCallerFactory(limitsRouter);

function getContext() {
  return {
    db: mockDb,
    headers: new Headers(),
    activeTeamId: 42,
    session: {
      user: {
        id: 7,
        email: "member@example.test",
        isWaitlisted: false,
        isAdmin: false,
        isBetaUser: true,
      },
    },
  } as any;
}

describe("limitsRouter resource authorization", () => {
  beforeEach(() => {
    mockDb.teamUser.findUnique.mockReset();
    Object.values(mockLimitService).forEach((mock) => mock.mockReset());
    mockDb.teamUser.findUnique.mockResolvedValue({
      teamId: 42,
      userId: 7,
      role: "MEMBER",
      team: { id: 42, name: "Tenant A" },
    });
    mockLimitService.checkContactBookLimit.mockResolvedValue({
      isLimitReached: false,
    });
  });

  it("allows SEND members to check a contact-book limit", async () => {
    await expect(
      createCaller(getContext()).get({ type: LimitReason.CONTACT_BOOK }),
    ).resolves.toEqual({ isLimitReached: false });
    expect(mockLimitService.checkContactBookLimit).toHaveBeenCalledWith(42);
  });

  it("blocks members from checking administrative limits", async () => {
    await expect(
      createCaller(getContext()).get({ type: LimitReason.TEAM_MEMBER }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(mockLimitService.checkTeamMemberLimit).not.toHaveBeenCalled();
  });

  it("blocks billing from checking SEND limits", async () => {
    mockDb.teamUser.findUnique.mockResolvedValue({
      teamId: 42,
      userId: 7,
      role: "BILLING",
      team: { id: 42, name: "Tenant A" },
    });

    await expect(
      createCaller(getContext()).get({ type: LimitReason.DOMAIN }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(mockLimitService.checkDomainLimit).not.toHaveBeenCalled();
  });

  it("allows an Admin to check the webhook limit", async () => {
    mockDb.teamUser.findUnique.mockResolvedValue({
      teamId: 42,
      userId: 7,
      role: "ADMIN",
      team: { id: 42, name: "Tenant A" },
    });
    mockLimitService.checkWebhookLimit.mockResolvedValue({
      isLimitReached: true,
      reason: "WEBHOOK",
    });

    await expect(
      createCaller(getContext()).get({ type: LimitReason.WEBHOOK }),
    ).resolves.toMatchObject({ isLimitReached: true });
    expect(mockLimitService.checkWebhookLimit).toHaveBeenCalledWith(42);
  });
});
