import { describe, expect, it, vi } from "vitest";

import { monitorMailRoleboxes } from "./mail-role-monitoring";

describe("monitorMailRoleboxes", () => {
  it("persists one alert per unavailable role and skips enabled mailboxes", async () => {
    const db = {
      domain: {
        findMany: vi
          .fn()
          .mockResolvedValue([{ id: 9, teamId: 7, name: "example.test" }]),
      },
      mailbox: {
        findMany: vi.fn().mockResolvedValue([
          {
            address: "postmaster@example.test",
            enabled: true,
            storeAccountId: "account-postmaster",
            storeCredentialCiphertext: "ciphertext-postmaster",
          },
          {
            address: "abuse@example.test",
            enabled: false,
            storeAccountId: null,
            storeCredentialCiphertext: null,
          },
        ]),
      },
      teamAction: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: "action-1" }),
      },
    };

    const result = await monitorMailRoleboxes(
      db as never,
      new Date("2026-12-19T12:00:00Z"),
    );

    expect(result).toEqual({ domainCount: 1, alertsCreated: 2 });
    expect(db.teamAction.create).toHaveBeenCalledTimes(2);
    expect(db.teamAction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        teamId: 7,
        action: "ALERT",
        actor: "mail-role-monitor",
        reason: "Role mailbox unavailable: abuse@example.test",
      }),
    });
  });

  it("deduplicates a recent alert", async () => {
    const db = {
      domain: {
        findMany: vi
          .fn()
          .mockResolvedValue([{ id: 9, teamId: 7, name: "example.test" }]),
      },
      mailbox: { findMany: vi.fn().mockResolvedValue([]) },
      teamAction: {
        findFirst: vi.fn().mockResolvedValue({ id: "existing" }),
        create: vi.fn(),
      },
    };

    const result = await monitorMailRoleboxes(db as never);

    expect(result.alertsCreated).toBe(0);
    expect(db.teamAction.create).not.toHaveBeenCalled();
  });

  it("alerts when an enabled role mailbox lacks its Stalwart store identity", async () => {
    const db = {
      domain: {
        findMany: vi
          .fn()
          .mockResolvedValue([{ id: 9, teamId: 7, name: "example.test" }]),
      },
      mailbox: {
        findMany: vi.fn().mockResolvedValue([
          {
            address: "postmaster@example.test",
            enabled: true,
            storeAccountId: null,
            storeCredentialCiphertext: null,
          },
          {
            address: "abuse@example.test",
            enabled: true,
            storeAccountId: "account-abuse",
            storeCredentialCiphertext: "ciphertext-abuse",
          },
          {
            address: "tlsrpt@example.test",
            enabled: true,
            storeAccountId: "account-tlsrpt",
            storeCredentialCiphertext: null,
          },
        ]),
      },
      teamAction: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: "action-1" }),
      },
    };

    const result = await monitorMailRoleboxes(db as never);

    expect(result).toEqual({ domainCount: 1, alertsCreated: 2 });
    expect(db.teamAction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        reason: "Role mailbox unavailable: postmaster@example.test",
      }),
    });
    expect(db.teamAction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        reason: "Role mailbox unavailable: tlsrpt@example.test",
      }),
    });
  });
});
