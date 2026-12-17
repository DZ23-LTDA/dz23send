import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, relative, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";
import type { DkimKeyMaterial } from "./owned-dkim-authority";

export type RspamdSyncResult = {
  keyPath: string;
  selectorMapPath: string;
  pathMapPath: string;
  selectorMapLine: string;
  pathMapLine: string;
};

function assertSafeKey(key: DkimKeyMaterial) {
  if (key.state !== "ACTIVE") {
    throw new Error("Only active DKIM keys may be synchronized to Rspamd");
  }
  if (!Number.isSafeInteger(key.tenantId) || key.tenantId <= 0) {
    throw new Error("Invalid DKIM tenant");
  }
  if (
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(
      key.domain,
    ) ||
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(key.selector)
  ) {
    throw new Error("Invalid DKIM path components");
  }
  if (!key.privateKeyPem.includes("BEGIN PRIVATE KEY")) {
    throw new Error("Invalid DKIM private key material");
  }
}

function confinedPath(rootDir: string, ...parts: string[]) {
  const root = resolve(rootDir);
  const candidate = resolve(root, ...parts);
  const relativePath = relative(root, candidate);
  if (
    relativePath.startsWith(".." + sep) ||
    relativePath === ".." ||
    relativePath.includes(`..${sep}`)
  ) {
    throw new Error("DKIM path escapes the Rspamd root");
  }
  return candidate;
}

export function rspamdKeyPath(rootDir: string, key: DkimKeyMaterial) {
  assertSafeKey(key);
  return confinedPath(
    rootDir,
    "dkim",
    String(key.tenantId),
    `${key.domain}.${key.selector}.key`,
  );
}

export function rspamdSelectorMapPath(rootDir: string) {
  return confinedPath(rootDir, "dkim_selectors.map");
}

export function rspamdPathMapPath(rootDir: string) {
  return confinedPath(rootDir, "dkim_paths.map");
}

export function rspamdSelectorMapLine(key: DkimKeyMaterial) {
  assertSafeKey(key);
  return `${key.domain} ${key.selector}`;
}

export function rspamdPathMapLine(rootDir: string, key: DkimKeyMaterial) {
  assertSafeKey(key);
  const keyPath = confinedPath(
    rootDir,
    "dkim",
    String(key.tenantId),
    `${key.domain}.${key.selector}.key`,
  );
  return `${key.domain} ${keyPath}`;
}

function currentKeysByDomain(keys: DkimKeyMaterial[]) {
  const current = new Map<string, DkimKeyMaterial>();
  for (const key of keys) {
    const previous = current.get(key.domain);
    if (!previous || key.version > previous.version) {
      current.set(key.domain, key);
    }
  }
  return [...current.values()];
}

async function atomicWrite(path: string, contents: string, mode: number) {
  await mkdir(dirname(path), { recursive: true });
  const temporaryPath = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryPath, contents, { encoding: "utf8", mode });
    await rename(temporaryPath, path);
  } finally {
    await rm(temporaryPath, { force: true });
  }
}

export async function reconcileRspamdDkimMap(
  rootDir: string,
  keys: DkimKeyMaterial[],
): Promise<RspamdSyncResult[]> {
  const activeKeys = keys.filter((key) => key.state === "ACTIVE");
  const currentKeys = currentKeysByDomain(activeKeys);
  const selectorLines = currentKeys
    .map((key) => rspamdSelectorMapLine(key))
    .sort((left, right) => left.localeCompare(right));
  const pathLines = currentKeys
    .map((key) => rspamdPathMapLine(rootDir, key))
    .sort((left, right) => left.localeCompare(right));
  const selectorMapPath = rspamdSelectorMapPath(rootDir);
  const pathMapPath = rspamdPathMapPath(rootDir);
  await atomicWrite(
    selectorMapPath,
    selectorLines.length ? `${selectorLines.join("\n")}\n` : "",
    0o600,
  );
  await atomicWrite(
    pathMapPath,
    pathLines.length ? `${pathLines.join("\n")}\n` : "",
    0o600,
  );

  const results: RspamdSyncResult[] = [];
  for (const key of activeKeys) {
    const keyPath = rspamdKeyPath(rootDir, key);
    await atomicWrite(keyPath, key.privateKeyPem, 0o600);
    results.push({
      keyPath,
      selectorMapPath,
      pathMapPath,
      selectorMapLine: rspamdSelectorMapLine(key),
      pathMapLine: rspamdPathMapLine(rootDir, key),
    });
  }
  return results;
}
