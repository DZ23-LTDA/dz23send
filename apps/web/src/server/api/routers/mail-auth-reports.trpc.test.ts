import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb } = vi.hoisted(() => ({
  mockDb: {
    teamUser: { findFirst: vi.fn() },
    mailAuthReport: { findMany: vi.fn() },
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
    mockDb.mailAuthReport.findMany.mockReset();
    mockDb.teamUser.findFirst.mockResolvedValue({
      teamId: 42,
      userId: 7,
      role: "MEMBER",
      team: { id: 42, name: "Tenant A" },
    });
    mockDb.mailAuthReport.findMany.mockResolvedValue([]);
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
});
