import { describe, expect, it, vi } from "vitest";
import { runMailboxProvisioningSaga } from "./mailbox-provisioning-saga";

const account = { accountId: "acct-1", credential: "test-credential" };

describe("mailbox provisioning saga", () => {
  it("persists the authoritative record after provisioning", async () => {
    const store = {
      provisionAccount: vi.fn().mockResolvedValue(account),
      deleteAccount: vi.fn(),
    };
    const persist = vi.fn().mockResolvedValue({ id: "mailbox-1" });

    await expect(
      runMailboxProvisioningSaga({
        store,
        address: "alice@example.test",
        quotaBytes: 1024n,
        persist,
      }),
    ).resolves.toEqual({ id: "mailbox-1" });
    expect(persist).toHaveBeenCalledWith(account);
    expect(store.deleteAccount).not.toHaveBeenCalled();
  });

  it("compensates the Stalwart account when the Postgres write fails", async () => {
    const store = {
      provisionAccount: vi.fn().mockResolvedValue(account),
      deleteAccount: vi.fn().mockResolvedValue(undefined),
    };
    const databaseError = new Error("unique mailbox address");

    await expect(
      runMailboxProvisioningSaga({
        store,
        address: "alice@example.test",
        quotaBytes: 1024n,
        persist: vi.fn().mockRejectedValue(databaseError),
      }),
    ).rejects.toBe(databaseError);
    expect(store.deleteAccount).toHaveBeenCalledWith(account.accountId);
  });

  it("surfaces compensation failure through the audit hook while preserving the DB error", async () => {
    const store = {
      provisionAccount: vi.fn().mockResolvedValue(account),
      deleteAccount: vi.fn().mockRejectedValue(new Error("store unavailable")),
    };
    const onCompensationFailure = vi.fn();
    const databaseError = new Error("database unavailable");

    await expect(
      runMailboxProvisioningSaga({
        store,
        address: "alice@example.test",
        quotaBytes: 1024n,
        persist: vi.fn().mockRejectedValue(databaseError),
        onCompensationFailure,
      }),
    ).rejects.toBe(databaseError);
    expect(onCompensationFailure).toHaveBeenCalledWith(
      expect.any(Error),
      account,
    );
  });
});
