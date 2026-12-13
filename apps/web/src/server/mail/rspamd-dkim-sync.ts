import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, relative, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";
import type { DkimKeyMaterial } from "./owned-dkim-authority";

export type RspamdSyncResult = {
  keyPath: string;
  mapPath: string;
  mapLine: string;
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
  if (relativePath.startsWith(".." + sep) || relativePath === ".." || relativePath.includes(`..${sep}`)) {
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

export function rspamdMapPath(rootDir: string) {
  return confinedPath(rootDir, "dkim_signing.map");
}

export function rspamdMapLine(rootDir: string, key: DkimKeyMaterial) {
  const keyPath = rspamdKeyPath(rootDir, key);
  const mapName = `${key.selector}._domainkey.${key.domain}`;
  return `${mapName} ${keyPath}`;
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
  const lines = activeKeys
    .map((key) => rspamdMapLine(rootDir, key))
    .sort((left, right) => left.localeCompare(right));
  const mapPath = rspamdMapPath(rootDir);
  await atomicWrite(mapPath, lines.length ? `${lines.join("\n")}\n` : "", 0o600);

  const results: RspamdSyncResult[] = [];
  for (const key of activeKeys) {
    const keyPath = rspamdKeyPath(rootDir, key);
    await atomicWrite(keyPath, key.privateKeyPem, 0o600);
    results.push({ keyPath, mapPath, mapLine: rspamdMapLine(rootDir, key) });
  }
  return results;
}
