import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createDkimKeyMaterial } from "./owned-dkim-authority";
import {
  reconcileRspamdDkimMap,
  rspamdKeyPath,
} from "./rspamd-dkim-sync";

async function fixtureRoot() {
  return mkdtemp(join(tmpdir(), "dz23-rspamd-dkim-"));
}

describe("Rspamd DKIM sync fixture", () => {
  it("writes active keys atomically and keeps private material out of the map", async () => {
    const root = await fixtureRoot();
    const key = createDkimKeyMaterial({
      tenantId: 7,
      domain: "example.test",
      state: "ACTIVE",
    });

    const [result] = await reconcileRspamdDkimMap(root, [key]);
    expect(result).toBeDefined();
    if (!result) return;
    const map = await readFile(result.mapPath, "utf8");
    const privateFile = await readFile(result.keyPath, "utf8");

    expect(map).toContain("dz23._domainkey.example.test");
    expect(map).toContain(result.keyPath);
    expect(map).not.toContain("BEGIN PRIVATE KEY");
    expect(privateFile).toBe(key.privateKeyPem);
    if (process.platform !== "win32") {
      expect((await stat(result.keyPath)).mode & 0o777).toBe(0o600);
    }
  });

  it("reconciles rotation and retirement deterministically", async () => {
    const root = await fixtureRoot();
    const first = createDkimKeyMaterial({
      tenantId: 7,
      domain: "example.test",
      selector: "dz23-old",
      state: "ACTIVE",
    });
    const second = createDkimKeyMaterial({
      tenantId: 7,
      domain: "example.test",
      selector: "dz23-new",
      state: "ACTIVE",
    });

    await reconcileRspamdDkimMap(root, [first, second]);
    const both = await readFile(join(root, "dkim_signing.map"), "utf8");
    expect(both.indexOf("dz23-new")).toBeLessThan(both.indexOf("dz23-old"));

    await reconcileRspamdDkimMap(root, [
      { ...first, state: "RETIRED" },
      second,
    ]);
    const rotated = await readFile(join(root, "dkim_signing.map"), "utf8");
    expect(rotated).toContain("dz23-new._domainkey.example.test");
    expect(rotated).not.toContain("dz23-old._domainkey.example.test");
  });

  it("rejects unsafe key paths before writing", async () => {
    const root = await fixtureRoot();
    const unsafe = createDkimKeyMaterial({
      tenantId: 7,
      domain: "example.test",
      state: "ACTIVE",
    });
    expect(() =>
      rspamdKeyPath(root, { ...unsafe, domain: "../outside" }),
    ).toThrow("path components");
  });
});
