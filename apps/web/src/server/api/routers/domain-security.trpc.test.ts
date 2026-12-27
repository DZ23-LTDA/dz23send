import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockDb,
  mockGetDomain,
  mockGetDomains,
  mockSendEmail,
  mockHasModuleEntitlement,
} = vi.hoisted(() => ({
  mockDb: {
    teamUser: { findUnique: vi.fn(), findMany: vi.fn() },
    domain: { findUnique: vi.fn(), findFirst: vi.fn() },
  },
  mockGetDomain: vi.fn(),
  mockGetDomains: vi.fn(),
  mockSendEmail: vi.fn(),
  mockHasModuleEntitlement: vi.fn(),
}));

vi.mock("~/server/db", () => ({ db: mockDb }));
vi.mock("~/server/auth", () => ({ getServerAuthSession: vi.fn() }));
vi.mock("~/server/service/domain-service", () => ({
  createDomain: vi.fn(),
  deleteDomain: vi.fn(),
  getDomain: mockGetDomain,
  getDomains: mockGetDomains,
  updateDomain: vi.fn(),
}));
vi.mock("~/server/service/email-service", () => ({ sendEmail: mockSendEmail }));
vi.mock("~/server/billing/module-entitlements", () => ({
  hasModuleEntitlement: mockHasModuleEntitlement,
}));
vi.mock("~/server/service/ses-settings-service", () => ({
  SesSettingsService: { getAllSettings: vi.fn() },
}));
vi.mock("~/server/mail/transport-policy", () => ({
  isOwnedSmtpProduction: vi.fn(() => false),
}));
vi.mock("~/env", () => ({ env: { AWS_DEFAULT_REGION: "us-east-1" } }));

import { createCallerFactory } from "~/server/api/trpc";
import { domainRouter } from "./domain";

const createCaller = createCallerFactory(domainRouter);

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

describe("domainRouter domains authorization", () => {
  beforeEach(() => {
    mockDb.teamUser.findUnique.mockReset();
    mockDb.domain.findUnique.mockReset();
    mockDb.domain.findFirst.mockReset();
    mockGetDomain.mockReset();
    mockGetDomains.mockReset();
    mockSendEmail.mockReset();
    mockHasModuleEntitlement.mockReset();
    mockHasModuleEntitlement.mockResolvedValue(true);
    mockDb.teamUser.findUnique.mockResolvedValue({
      teamId: 42,
      userId: 7,
      role: "MEMBER",
      team: { id: 42, name: "Tenant A" },
    });
    mockGetDomains.mockResolvedValue([{ id: 9, name: "example.test" }]);
    mockDb.domain.findUnique.mockResolvedValue({
      id: 9,
      teamId: 42,
      name: "example.test",
    });
    mockDb.domain.findFirst.mockResolvedValue({
      id: 9,
      teamId: 42,
      name: "example.test",
    });
    mockSendEmail.mockResolvedValue({ id: "email_1" });
    mockGetDomain.mockResolvedValue({ id: 9, name: "example.test" });
  });

  it("allows SEND members to list tenant domains", async () => {
    await expect(createCaller(getContext()).domains()).resolves.toEqual([
      { id: 9, name: "example.test" },
    ]);
    expect(mockGetDomains).toHaveBeenCalledWith(42);
  });

  it("blocks billing members before reading domains", async () => {
    mockDb.teamUser.findUnique.mockResolvedValue({
      teamId: 42,
      userId: 7,
      role: "BILLING",
      team: { id: 42, name: "Tenant A" },
    });

    await expect(createCaller(getContext()).domains()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect(mockGetDomains).not.toHaveBeenCalled();
  });

  it("allows SEND members to read one tenant domain", async () => {
    await expect(
      createCaller(getContext()).getDomain({ id: 9 }),
    ).resolves.toEqual({ id: 9, name: "example.test" });
    expect(mockDb.domain.findUnique).toHaveBeenCalledWith({
      where: { id: 9, teamId: 42 },
    });
    expect(mockGetDomain).toHaveBeenCalledWith(9, 42);
  });

  it("blocks billing before resolving a single domain", async () => {
    mockDb.teamUser.findUnique.mockResolvedValue({
      teamId: 42,
      userId: 7,
      role: "BILLING",
      team: { id: 42, name: "Tenant A" },
    });

    await expect(
      createCaller(getContext()).getDomain({ id: 9 }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(mockDb.domain.findUnique).not.toHaveBeenCalled();
    expect(mockGetDomain).not.toHaveBeenCalled();
  });

  it("allows SEND members to send a test email for a tenant domain", async () => {
    await expect(
      createCaller(getContext()).sendTestEmailFromDomain({ id: 9 }),
    ).resolves.toEqual({ id: "email_1" });
    expect(mockDb.domain.findFirst).toHaveBeenCalledWith({
      where: { id: 9, teamId: 42 },
    });
    expect(mockSendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        teamId: 42,
        from: "hello@example.test",
      }),
    );
  });

  it("blocks BILLING members before looking up or sending a test email", async () => {
    mockDb.teamUser.findUnique.mockResolvedValue({
      teamId: 42,
      userId: 7,
      role: "BILLING",
      team: { id: 42, name: "Tenant A" },
    });

    await expect(
      createCaller(getContext()).sendTestEmailFromDomain({ id: 9 }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(mockDb.domain.findFirst).not.toHaveBeenCalled();
    expect(mockSendEmail).not.toHaveBeenCalled();
  });
});
