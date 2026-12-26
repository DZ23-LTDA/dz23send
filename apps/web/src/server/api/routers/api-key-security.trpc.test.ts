import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb, mockAddApiKey, mockUpdateApiKey, mockDeleteApiKey, mockConsumeStepUp } =
  vi.hoisted(() => ({
    mockDb: {
      teamUser: { findFirst: vi.fn(), findMany: vi.fn() },
      apiKey: { findUnique: vi.fn(), findMany: vi.fn() },
    },
    mockAddApiKey: vi.fn(),
    mockUpdateApiKey: vi.fn(),
    mockDeleteApiKey: vi.fn(),
    mockConsumeStepUp: vi.fn(),
  }));

vi.mock("~/server/db", () => ({ db: mockDb }));
vi.mock("~/server/auth", () => ({ getServerAuthSession: vi.fn() }));
vi.mock("~/server/service/api-service", () => ({
  addApiKey: mockAddApiKey,
  updateApiKey: mockUpdateApiKey,
  deleteApiKey: mockDeleteApiKey,
}));
vi.mock("~/server/webauthn/service", () => ({
  consumeStepUp: mockConsumeStepUp,
  getSessionTokenFromCookie: vi.fn(() => "session-token"),
}));

import { ApiPermission } from "@prisma/client";
import { createCallerFactory } from "~/server/api/trpc";
import { apiRouter } from "./api";

const createCaller = createCallerFactory(apiRouter);

function getContext() {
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
  } as any;
}

describe("API key management authorization", () => {
  beforeEach(() => {
    mockDb.teamUser.findFirst.mockReset();
    mockDb.teamUser.findMany.mockImplementation(async (args) => {
      const value = await mockDb.teamUser.findFirst(args);
      return value ? [value] : [];
    });
    mockDb.apiKey.findUnique.mockReset();
    mockDb.apiKey.findMany.mockReset();
    mockAddApiKey.mockReset();
    mockUpdateApiKey.mockReset();
    mockDeleteApiKey.mockReset();
    mockConsumeStepUp.mockReset();
    mockConsumeStepUp.mockResolvedValue(undefined);
    mockDb.teamUser.findFirst.mockResolvedValue({
      userId: 7,
      teamId: 42,
      role: "ADMIN",
      team: { id: 42, name: "API Team" },
    });
    mockAddApiKey.mockResolvedValue("us_fixture_secret");
    mockUpdateApiKey.mockResolvedValue({ id: 9 });
    mockDeleteApiKey.mockResolvedValue({ id: 9 });
  });

  it("allows an admin to create an MCP_READ key", async () => {
    await createCaller(getContext()).createToken({
      name: "agent read-only",
      permission: ApiPermission.MCP_READ,
      stepUpToken: "step-up-token",
    });

    expect(mockAddApiKey).toHaveBeenCalledWith({
      name: "agent read-only",
      permission: ApiPermission.MCP_READ,
      teamId: 42,
      domainId: undefined,
    });
  });

  it("rejects a member before creating or deleting any API key", async () => {
    mockDb.teamUser.findFirst.mockResolvedValue({
      userId: 7,
      teamId: 42,
      role: "MEMBER",
      team: { id: 42, name: "API Team" },
    });

    await expect(
      createCaller(getContext()).createToken({
        name: "not allowed",
        permission: ApiPermission.MCP_READ,
        stepUpToken: "step-up-token",
      }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(mockAddApiKey).not.toHaveBeenCalled();
  });

  it("passes the owning team into deletion for defense in depth", async () => {
    mockDb.apiKey.findUnique.mockResolvedValue({ id: 9, teamId: 42 });

    await createCaller(getContext()).deleteApiKey({ id: 9, stepUpToken: "step-up-token" });

    expect(mockDeleteApiKey).toHaveBeenCalledWith(9, 42);
  });
});
