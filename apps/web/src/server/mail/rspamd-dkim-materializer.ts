import { decryptDkimPrivateKey } from "./dkim-key-crypto";
import type {
  DkimKeyMaterial,
  DkimKeyState,
} from "./owned-dkim-authority";
import { reconcileRspamdDkimMap, type RspamdSyncResult } from "./rspamd-dkim-sync";

/** The narrow persisted shape needed by the Rspamd boundary. */
export type PersistedDkimKey = {
  id: string;
  teamId: number;
  domainId: number;
  domain: string;
  selector: string;
  version: number;
  state: DkimKeyState;
  publicKey: string;
  privateKeyCiphertext: string;
  createdAt: Date | string;
};

function assertPersistedKey(key: PersistedDkimKey) {
  if (!key.id || !Number.isSafeInteger(key.teamId) || key.teamId <= 0) {
    throw new Error("Invalid persisted DKIM identity");
  }
  if (!Number.isSafeInteger(key.domainId) || key.domainId <= 0) {
    throw new Error("Invalid persisted DKIM domain");
  }
  if (!Number.isSafeInteger(key.version) || key.version < 1) {
    throw new Error("Invalid persisted DKIM version");
  }
  if (!key.publicKey.trim()) {
    throw new Error("Invalid persisted DKIM public key");
  }
}

function toCreatedAt(value: Date | string) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid persisted DKIM creation date");
  }
  return date.toISOString();
}

/**
 * Decrypts only active persisted keys at the signer boundary.
 * Non-active keys are intentionally ignored without touching their ciphertext.
 */
export function materializeActiveDkimKeys(
  keys: PersistedDkimKey[],
  masterKey: string,
): DkimKeyMaterial[] {
  return keys
    .filter((key) => key.state === "ACTIVE")
    .map((key) => {
      assertPersistedKey(key);
      return {
        tenantId: key.teamId,
        domain: key.domain,
        selector: key.selector,
        version: key.version,
        state: key.state,
        publicKeyBase64: key.publicKey,
        privateKeyPem: decryptDkimPrivateKey(key.privateKeyCiphertext, masterKey),
        createdAt: toCreatedAt(key.createdAt),
      };
    });
}

/**
 * Materialization happens completely before the filesystem reconciliation.
 * A decryption failure therefore leaves the previous Rspamd map untouched.
 */
export async function reconcilePersistedDkimKeys(
  rootDir: string,
  keys: PersistedDkimKey[],
  masterKey: string,
): Promise<RspamdSyncResult[]> {
  const materialized = materializeActiveDkimKeys(keys, masterKey);
  return reconcileRspamdDkimMap(rootDir, materialized);
}
