import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb } = vi.hoisted(() => ({
  mockDb: {
    teamUser: { findFirst: vi.fn(), findMany: vi.fn() },
    mailAuthReport: { findMany: vi.fn() },
    domain: { findMany: vi.fn() },
    mailbox: { findMany: vi.fn() },
  },
}));

vi.mock("~/server/db", () => ({ db: mockDb }));
vi.mock("~/server/auth", () => ({ getServerAuthSession: vi.fn() }));

import { createCallerFactory } from "~/server/api/trpc";
import { mailAuthReportsRouter } from "./mail-auth-reports";

const createCaller = createCallerFactory(mailAuthReportsRouter);

function getContext() {
  return {
    db: mockDb,
    headers: new Headers(),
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

describe("mailAuthReportsRouter tenant boundary", () => {
  beforeEach(() => {
    mockDb.teamUser.findFirst.mockReset();
    mockDb.teamUser.findMany.mockImplementation(async (args) => {
      const value = await mockDb.teamUser.findFirst(args);
      return value ? [value] : [];
    });
    mockDb.mailAuthReport.findMany.mockReset();
    mockDb.domain.findMany.mockReset();
    mockDb.mailbox.findMany.mockReset();
    mockDb.teamUser.findFirst.mockResolvedValue({
      teamId: 42,
      userId: 7,
      role: "ADMIN",
      team: { id: 42, name: "Tenant A" },
    });
    mockDb.mailAuthReport.findMany.mockResolvedValue([]);
    mockDb.domain.findMany.mockResolvedValue([{ id: 9, name: "example.test" }]);
    mockDb.mailbox.findMany.mockResolvedValue([
      {
        address: "postmaster@example.test",
        enabled: true,
        messages: [{ createdAt: new Date("2026-12-19T10:00:00.000Z") }],
      },
    ]);
  });

  it("uses the authenticated team and bounded query input", async () => {
    await createCaller(getContext()).list({
      domainId: 9,
      type: "DMARC",
      limit: 100,
    });

    expect(mockDb.mailAuthReport.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          teamId: 42,
          domainId: 9,
          type: "DMARC",
        }),
        take: 100,
      }),
    );
  });

  it("does not accept an invalid date range", async () => {
    await expect(
      createCaller(getContext()).list({
        from: new Date("2026-12-20T00:00:00.000Z"),
        to: new Date("2026-12-19T00:00:00.000Z"),
      }),
    ).rejects.toThrow("REPORT_DATE_RANGE_INVALID");
    expect(mockDb.mailAuthReport.findMany).not.toHaveBeenCalled();
  });

  it("returns only the authenticated team's operational role status", async () => {
    const result = await createCaller(getContext()).roleStatus({});

    expect(result).toHaveLength(3);
    expect(result.find((role) => role.role === "postmaster")).toMatchObject({
      domain: "example.test",
      exists: true,
      enabled: true,
    });
    expect(result.find((role) => role.role === "abuse")).toMatchObject({
      exists: false,
      enabled: false,
      lastReceivedAt: null,
    });
    expect(mockDb.domain.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { teamId: 42, id: undefined } }),
    );
    expect(mockDb.mailbox.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { teamId: 42 } }),
    );
  });

  it("blocks members from reading mail authentication reports", async () => {
    mockDb.teamUser.findFirst.mockResolvedValue({
      teamId: 42,
      userId: 7,
      role: "MEMBER",
      team: { id: 42, name: "Tenant A" },
    });
    mockDb.mailAuthReport.findMany.mockClear();
    mockDb.domain.findMany.mockClear();
    mockDb.mailbox.findMany.mockClear();

    const caller = createCaller(getContext());

    await expect(caller.list({ limit: 50 })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(caller.roleStatus({})).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect(mockDb.mailAuthReport.findMany).not.toHaveBeenCalled();
    expect(mockDb.domain.findMany).not.toHaveBeenCalled();
    expect(mockDb.mailbox.findMany).not.toHaveBeenCalled();
  });
});
