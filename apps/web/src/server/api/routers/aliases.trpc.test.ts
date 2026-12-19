import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockDb,
  mockCreateDestination,
  mockCreateMxCutoverPlan,
  mockListMxCutoverPlans,
  mockBeginMxCutoverParallel,
  mockActivateMxCutover,
  mockRollbackMxCutover,
  mockVerifyMxCutoverPlan,
} = vi.hoisted(() => ({
  mockDb: {
    teamUser: { findFirst: vi.fn(), findMany: vi.fn() },
    teamModuleEntitlement: { findUnique: vi.fn() },
  },
  mockCreateDestination: vi.fn(),
  mockCreateMxCutoverPlan: vi.fn(),
  mockListMxCutoverPlans: vi.fn(),
  mockBeginMxCutoverParallel: vi.fn(),
  mockActivateMxCutover: vi.fn(),
  mockRollbackMxCutover: vi.fn(),
  mockVerifyMxCutoverPlan: vi.fn(),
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
vi.mock("~/server/service/mx-cutover-service", () => ({
  activateMxCutover: mockActivateMxCutover,
  beginMxCutoverParallel: mockBeginMxCutoverParallel,
  createMxCutoverPlan: mockCreateMxCutoverPlan,
  listMxCutoverPlans: mockListMxCutoverPlans,
  rollbackMxCutover: mockRollbackMxCutover,
  verifyMxCutoverPlan: mockVerifyMxCutoverPlan,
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
    mockDb.teamUser.findMany.mockImplementation(async (args) => {
      const value = await mockDb.teamUser.findFirst(args);
      return value ? [value] : [];
    });
    mockDb.teamModuleEntitlement.findUnique.mockReset();
    mockCreateDestination.mockReset();
    mockCreateMxCutoverPlan.mockReset();
    mockListMxCutoverPlans.mockReset();
    mockBeginMxCutoverParallel.mockReset();
    mockActivateMxCutover.mockReset();
    mockRollbackMxCutover.mockReset();
    mockVerifyMxCutoverPlan.mockReset();
    mockDb.teamUser.findFirst.mockResolvedValue({
      teamId: 42,
      userId: 7,
      role: "ADMIN",
      team: { id: 42, name: "Forwarding Team" },
    });
    mockDb.teamModuleEntitlement.findUnique.mockResolvedValue({
      enabled: true,
    });
    mockCreateDestination.mockResolvedValue({
      destination: { id: "destination-1", email: "destination@example.test" },
      verificationToken: undefined,
    });
    mockCreateMxCutoverPlan.mockResolvedValue({
      id: "cutover-1",
      teamId: 42,
      domain: "example.test",
      previousMx: ["old.example.test"],
      candidateMx: ["mx.example.test"],
      state: "PLANNED",
    });
    mockListMxCutoverPlans.mockResolvedValue([]);
    mockVerifyMxCutoverPlan.mockResolvedValue({ status: "RESOLVED" });
  });

  it("passes the authenticated team scope to destination creation", async () => {
    const result = await createCaller(getContext()).createDestination({
      email: "Destination@Example.Test",
    });

    expect(result.destination.email).toBe("destination@example.test");
    expect(mockCreateDestination).toHaveBeenCalledWith(
      42,
      "Destination@Example.Test",
    );
  });

  it("rejects a non-admin before touching the destination service", async () => {
    mockDb.teamUser.findFirst.mockResolvedValue({
      teamId: 42,
      userId: 7,
      role: "MEMBER",
      team: { id: 42, name: "Forwarding Team" },
    });

    await expect(
      createCaller(getContext("MEMBER")).createDestination({
        email: "destination@example.test",
      }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(mockCreateDestination).not.toHaveBeenCalled();
  });

  it("rejects forwarding when the Forward module is disabled", async () => {
    mockDb.teamModuleEntitlement.findUnique.mockResolvedValue({
      enabled: false,
    });

    await expect(
      createCaller(getContext()).createDestination({
        email: "destination@example.test",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mockCreateDestination).not.toHaveBeenCalled();
  });

  it("maps missing production sender configuration to a precondition error", async () => {
    mockCreateDestination.mockRejectedValue(
      new Error("DZ23_FROM_EMAIL_REQUIRED"),
    );

    await expect(
      createCaller(getContext()).createDestination({
        email: "destination@example.test",
      }),
    ).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message: "DZ23 sender address is not configured",
    });
  });

  it("passes the authenticated team scope to MX cutover creation", async () => {
    const result = await createCaller(getContext()).createMxCutoverPlan({
      domain: "example.test",
      previousMx: ["old.example.test"],
      candidateMx: ["mx.example.test"],
    });

    expect(result.id).toBe("cutover-1");
    expect(mockCreateMxCutoverPlan).toHaveBeenCalledWith(42, {
      domain: "example.test",
      previousMx: ["old.example.test"],
      candidateMx: ["mx.example.test"],
    });
  });

  it("rejects a non-admin before mutating MX cutover state", async () => {
    mockDb.teamUser.findFirst.mockResolvedValue({
      teamId: 42,
      userId: 7,
      role: "MEMBER",
      team: { id: 42, name: "Forwarding Team" },
    });

    await expect(
      createCaller(getContext("MEMBER")).beginMxCutoverParallel({
        id: "cmxplan000000000000000001",
      }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(mockBeginMxCutoverParallel).not.toHaveBeenCalled();
  });

  it("allows a forwarding member to read only their team's cutover plans", async () => {
    await createCaller(getContext("MEMBER")).listMxCutoverPlans();
    expect(mockListMxCutoverPlans).toHaveBeenCalledWith(42);
  });

  it("rejects cutover mutations when forwarding is disabled", async () => {
    mockDb.teamModuleEntitlement.findUnique.mockResolvedValue({
      enabled: false,
    });

    await expect(
      createCaller(getContext()).rollbackMxCutover({
        id: "cmxplan000000000000000001",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mockRollbackMxCutover).not.toHaveBeenCalled();
  });

  it("passes the authenticated team scope to persisted DNS verification", async () => {
    await createCaller(getContext()).verifyMxCutoverPlan({
      id: "cmxplan000000000000000001",
    });
    expect(mockVerifyMxCutoverPlan).toHaveBeenCalledWith(
      42,
      "cmxplan000000000000000001",
    );
  });

  it("maps an unverified MX candidate to a precondition error", async () => {
    mockActivateMxCutover.mockRejectedValue(
      new Error("MX_CUTOVER_DNS_NOT_VERIFIED"),
    );

    await expect(
      createCaller(getContext()).activateMxCutover({
        id: "cmxplan000000000000000001",
      }),
    ).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message:
        "Candidate MX records must be verified within the last 15 minutes",
    });
    expect(mockActivateMxCutover).toHaveBeenCalledWith(
      42,
      "cmxplan000000000000000001",
    );
  });
});
