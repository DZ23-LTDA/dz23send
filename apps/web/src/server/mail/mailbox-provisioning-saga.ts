export type ProvisionedMailboxAccount = {
  accountId: string;
  credential: string;
};

export type MailboxProvisioningStore = {
  provisionAccount: (
    address: string,
    quotaBytes: bigint,
    provisioningKey?: string,
  ) => Promise<ProvisionedMailboxAccount>;
  deleteAccount: (accountId: string) => Promise<void>;
};

/**
 * Runs the irreversible side-effect first and compensates it when the
 * authoritative Postgres write fails. The original database error always
 * remains the error observed by the caller; compensation failures are sent to
 * the optional audit hook instead of being silently mistaken for success.
 */
export async function runMailboxProvisioningSaga<T>(input: {
  store: MailboxProvisioningStore;
  address: string;
  quotaBytes: bigint;
  provisioningKey?: string;
  persist: (account: ProvisionedMailboxAccount) => Promise<T>;
  onCompensationFailure?: (error: unknown, account: ProvisionedMailboxAccount) => void;
}) {
  const account = await input.store.provisionAccount(
    input.address,
    input.quotaBytes,
    input.provisioningKey,
  );
  try {
    return await input.persist(account);
  } catch (error) {
    try {
      await input.store.deleteAccount(account.accountId);
    } catch (compensationError) {
      input.onCompensationFailure?.(compensationError, account);
    }
    throw error;
  }
}
