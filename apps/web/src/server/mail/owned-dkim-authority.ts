import { generateKeyPairSync } from "node:crypto";

const DEFAULT_SELECTOR = "dz23";
const MIN_RSA_BITS = 2048;

export type DkimKeyState = "PENDING" | "ACTIVE" | "RETIRED";

export type DkimKeyMaterial = {
  tenantId: number;
  domain: string;
  selector: string;
  version: number;
  state: DkimKeyState;
  publicKeyBase64: string;
  privateKeyPem: string;
  createdAt: string;
};

export type DkimDnsRecord = {
  name: string;
  type: "TXT";
  value: string;
};

export type RspamdDkimMapEntry = {
  selector: string;
  domain: string;
  privateKeyPath: string;
};

export type DkimKeyStore = {
  save(key: DkimKeyMaterial): Promise<void>;
  listActive(tenantId: number, domain: string): Promise<DkimKeyMaterial[]>;
};

function normalizeDomain(domain: string) {
  const normalized = domain.trim().toLowerCase().replace(/\.$/, "");
  if (
    !normalized ||
    normalized.length > 253 ||
    normalized.includes("..") ||
    !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(
      normalized,
    )
  ) {
    throw new Error("Invalid DKIM domain");
  }
  return normalized;
}

function normalizeSelector(selector: string) {
  const normalized = selector.trim().toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(normalized)) {
    throw new Error("Invalid DKIM selector");
  }
  return normalized;
}

function publicKeyToDnsValue(publicKeyPem: string) {
  return publicKeyPem
    .replace("-----BEGIN PUBLIC KEY-----", "")
    .replace("-----END PUBLIC KEY-----", "")
    .replace(/\s+/g, "");
}

function privateKeyPath(tenantId: number, domain: string, selector: string) {
  return `/var/lib/rspamd/dkim/${tenantId}/${domain}.${selector}.key`;
}

export function createDkimKeyMaterial(input: {
  tenantId: number;
  domain: string;
  selector?: string;
  version?: number;
  state?: DkimKeyState;
  modulusLength?: number;
  now?: Date;
}): DkimKeyMaterial {
  if (!Number.isSafeInteger(input.tenantId) || input.tenantId <= 0) {
    throw new Error("Invalid DKIM tenant");
  }
  const domain = normalizeDomain(input.domain);
  const selector = normalizeSelector(input.selector ?? DEFAULT_SELECTOR);
  const modulusLength = input.modulusLength ?? MIN_RSA_BITS;
  if (!Number.isSafeInteger(modulusLength) || modulusLength < MIN_RSA_BITS) {
    throw new Error("DKIM RSA key must be at least 2048 bits");
  }
  const version = input.version ?? 1;
  if (!Number.isSafeInteger(version) || version < 1) {
    throw new Error("Invalid DKIM key version");
  }

  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });

  return {
    tenantId: input.tenantId,
    domain,
    selector,
    version,
    state: input.state ?? "PENDING",
    publicKeyBase64: publicKeyToDnsValue(publicKey),
    privateKeyPem: privateKey,
    createdAt: (input.now ?? new Date()).toISOString(),
  };
}

export function dkimDnsRecord(key: DkimKeyMaterial): DkimDnsRecord {
  return {
    name: `${key.selector}._domainkey.${key.domain}`,
    type: "TXT",
    value: `v=DKIM1; k=rsa; p=${key.publicKeyBase64}`,
  };
}

export function rspamdDkimMapEntry(key: DkimKeyMaterial): RspamdDkimMapEntry {
  if (key.state !== "ACTIVE") {
    throw new Error("Only active DKIM keys may be synchronized to Rspamd");
  }
  return {
    selector: key.selector,
    domain: key.domain,
    privateKeyPath: privateKeyPath(key.tenantId, key.domain, key.selector),
  };
}

export async function activateDkimKey(
  store: DkimKeyStore,
  key: DkimKeyMaterial,
) {
  const activeKeys = await store.listActive(key.tenantId, key.domain);
  if (activeKeys.some((active) => active.selector === key.selector)) {
    throw new Error("DKIM selector is already active for this tenant/domain");
  }
  await store.save({ ...key, state: "ACTIVE" });
}
