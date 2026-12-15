export type MailboxProvisioningRecord = {
  id: string;
  address: string;
  enabled: boolean;
  storeAccountId: string | null;
};

export type StoreMailboxAccount = {
  accountId: string;
  address: string;
};

export type MailboxProvisioningDrift =
  | {
      kind: "DB_ENABLED_STORE_ACCOUNT_MISSING";
      mailboxId: string;
      address: string;
      storeAccountId: string;
    }
  | {
      kind: "DB_DISABLED_STORE_ACCOUNT_PRESENT";
      mailboxId: string;
      address: string;
      storeAccountId: string;
    }
  | {
      kind: "DB_STORE_ACCOUNT_ADDRESS_MISMATCH";
      mailboxId: string;
      address: string;
      storeAccountId: string;
      storeAddress: string;
    }
  | {
      kind: "ORPHAN_STORE_ACCOUNT";
      accountId: string;
      address: string;
    };

function normalizeAddress(value: string) {
  return value.trim().toLowerCase();
}

/**
 * Compares the Postgres control-plane inventory with the Stalwart inventory.
 * The result is intentionally diagnostic: automated reconciliation must not
 * destroy an account or mailbox without an explicit, auditable repair.
 */
export function detectMailboxProvisioningDrift(
  mailboxes: readonly MailboxProvisioningRecord[],
  storeAccounts: readonly StoreMailboxAccount[],
): MailboxProvisioningDrift[] {
  const byAccountId = new Map(storeAccounts.map((account) => [account.accountId, account]));
  const knownStoreIds = new Set<string>();
  const drift: MailboxProvisioningDrift[] = [];

  for (const mailbox of mailboxes) {
    if (!mailbox.storeAccountId) {
      if (mailbox.enabled) {
        drift.push({
          kind: "DB_ENABLED_STORE_ACCOUNT_MISSING",
          mailboxId: mailbox.id,
          address: mailbox.address,
          storeAccountId: "<missing>",
        });
      }
      continue;
    }

    knownStoreIds.add(mailbox.storeAccountId);
    const account = byAccountId.get(mailbox.storeAccountId);
    if (!account) {
      drift.push({
        kind: "DB_ENABLED_STORE_ACCOUNT_MISSING",
        mailboxId: mailbox.id,
        address: mailbox.address,
        storeAccountId: mailbox.storeAccountId,
      });
      continue;
    }

    if (!mailbox.enabled) {
      drift.push({
        kind: "DB_DISABLED_STORE_ACCOUNT_PRESENT",
        mailboxId: mailbox.id,
        address: mailbox.address,
        storeAccountId: account.accountId,
      });
    }

    if (normalizeAddress(account.address) !== normalizeAddress(mailbox.address)) {
      drift.push({
        kind: "DB_STORE_ACCOUNT_ADDRESS_MISMATCH",
        mailboxId: mailbox.id,
        address: mailbox.address,
        storeAccountId: account.accountId,
        storeAddress: account.address,
      });
    }
  }

  for (const account of storeAccounts) {
    if (!knownStoreIds.has(account.accountId)) {
      drift.push({
        kind: "ORPHAN_STORE_ACCOUNT",
        accountId: account.accountId,
        address: account.address,
      });
    }
  }

  return drift;
}
