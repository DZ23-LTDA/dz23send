import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockCreateDestination } = vi.hoisted(() => ({
  mockDb: {
    teamUser: { findFirst: vi.fn() },
    teamModuleEntitlement: { findUnique: vi.fn() },
  },
  mockCreateDestination: vi.fn(),
}));

vi.mock("~/server/db", () => ({ db: mockDb }));
vi.mock("~/server/auth", () => ({ getServerAuthSession: vi.fn() }));
vi.mock("~/server/service/alias-service", () => ({
  MAX_DESTINATIONS_PER_ALIAS: 10,
  createForwardingDestination: mockCreateDestination,
  createAlias: vi.fn(),
  importAliasesFromCsv: vi.fn(),
  listAliases: vi.fn(),
  revokeForwardingDestination: vi.fn(),
  rotateForwardingDestinationVerification: vi.fn(),
  verifyForwardingDestination: vi.fn(),
}));

import { createCallerFactory } from "~/server/api/trpc";
import { aliasesRouter } from "./aliases";

const createCaller = createCallerFactory(aliasesRouter);

function getContext(role: "ADMIN" | "MEMBER" = "ADMIN") {
  return {
    db: mockDb,
    headers: new Headers(),
    session: {
      user: {
        id: 7,
        email: "admin@example.test",
        isWaitlisted: false,
        isAdmin: false,
        isBetaUser: true,
      },
    },
    role,
  } as any;
}

describe("aliasesRouter destination authorization", () => {
  beforeEach(() => {
    mockDb.teamUser.findFirst.mockReset();
    mockDb.teamModuleEntitlement.findUnique.mockReset();
    mockCreateDestination.mockReset();
    mockDb.teamUser.findFirst.mockResolvedValue({
      teamId: 42,
      userId: 7,
      role: "ADMIN",
      team: { id: 42, name: "Forwarding Team" },
    });
    mockDb.teamModuleEntitlement.findUnique.mockResolvedValue({ enabled: true });
    mockCreateDestination.mockResolvedValue({
      destination: { id: "destination-1", email: "destination@example.test" },
      verificationToken: undefined,
    });
  });

  it("passes the authenticated team scope to destination creation", async () => {
    const result = await createCaller(getContext()).createDestination({
      email: "Destination@Example.Test",
    });

    expect(result.destination.email).toBe("destination@example.test");
    expect(mockCreateDestination).toHaveBeenCalledWith(42, "Destination@Example.Test");
  });

  it("rejects a non-admin before touching the destination service", async () => {
    mockDb.teamUser.findFirst.mockResolvedValue({
      teamId: 42,
      userId: 7,
      role: "MEMBER",
      team: { id: 42, name: "Forwarding Team" },
    });

    await expect(createCaller(getContext("MEMBER")).createDestination({
      email: "destination@example.test",
    })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(mockCreateDestination).not.toHaveBeenCalled();
  });

  it("rejects forwarding when the Forward module is disabled", async () => {
    mockDb.teamModuleEntitlement.findUnique.mockResolvedValue({ enabled: false });

    await expect(
      createCaller(getContext()).createDestination({
        email: "destination@example.test",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mockCreateDestination).not.toHaveBeenCalled();
  });

  it("maps missing production sender configuration to a precondition error", async () => {
    mockCreateDestination.mockRejectedValue(new Error("DZ23_FROM_EMAIL_REQUIRED"));

    await expect(createCaller(getContext()).createDestination({
      email: "destination@example.test",
    })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message: "DZ23 sender address is not configured",
    });
  });
});
