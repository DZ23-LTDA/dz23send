import { describe, expect, it } from "vitest";
import { detectMailboxProvisioningDrift } from "./mailbox-provisioning-reconciliation";

describe("mailbox provisioning drift detector", () => {
  it("accepts a matching enabled DB and Stalwart inventory", () => {
    expect(
      detectMailboxProvisioningDrift(
        [{ id: "mb_1", address: "Alice@Example.test", enabled: true, storeAccountId: "acct_1" }],
        [{ accountId: "acct_1", address: "alice@example.test" }],
      ),
    ).toEqual([]);
  });

  it("reports missing, disabled, mismatched, and orphaned accounts without repairing them", () => {
    expect(
      detectMailboxProvisioningDrift(
        [
          { id: "mb_missing", address: "missing@example.test", enabled: true, storeAccountId: "acct_missing" },
          { id: "mb_disabled", address: "disabled@example.test", enabled: false, storeAccountId: "acct_disabled" },
          { id: "mb_mismatch", address: "owner@example.test", enabled: true, storeAccountId: "acct_mismatch" },
        ],
        [
          { accountId: "acct_disabled", address: "disabled@example.test" },
          { accountId: "acct_mismatch", address: "other@example.test" },
          { accountId: "acct_orphan", address: "orphan@example.test" },
        ],
      ),
    ).toEqual([
      {
        kind: "DB_ENABLED_STORE_ACCOUNT_MISSING",
        mailboxId: "mb_missing",
        address: "missing@example.test",
        storeAccountId: "acct_missing",
      },
      {
        kind: "DB_DISABLED_STORE_ACCOUNT_PRESENT",
        mailboxId: "mb_disabled",
        address: "disabled@example.test",
        storeAccountId: "acct_disabled",
      },
      {
        kind: "DB_STORE_ACCOUNT_ADDRESS_MISMATCH",
        mailboxId: "mb_mismatch",
        address: "owner@example.test",
        storeAccountId: "acct_mismatch",
        storeAddress: "other@example.test",
      },
      { kind: "ORPHAN_STORE_ACCOUNT", accountId: "acct_orphan", address: "orphan@example.test" },
    ]);
  });
});
