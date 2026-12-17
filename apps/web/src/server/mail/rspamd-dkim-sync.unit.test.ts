import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createDkimKeyMaterial } from "./owned-dkim-authority";
import { reconcileRspamdDkimMap, rspamdKeyPath } from "./rspamd-dkim-sync";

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
    const selectorMap = await readFile(result.selectorMapPath, "utf8");
    const pathMap = await readFile(result.pathMapPath, "utf8");
    const privateFile = await readFile(result.keyPath, "utf8");

    expect(selectorMap).toContain("example.test dz23");
    expect(pathMap).toContain("example.test ");
    expect(pathMap).toContain("example.test.dz23.key");
    expect(selectorMap).not.toContain("BEGIN PRIVATE KEY");
    expect(pathMap).not.toContain("BEGIN PRIVATE KEY");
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
      version: 2,
      state: "ACTIVE",
    });

    await reconcileRspamdDkimMap(root, [first, second]);
    const both = await readFile(join(root, "dkim_selectors.map"), "utf8");
    expect(both).toContain("example.test dz23-new");
    expect(both).not.toContain("example.test dz23-old");

    await reconcileRspamdDkimMap(root, [
      { ...first, state: "RETIRED" },
      second,
    ]);
    const rotated = await readFile(join(root, "dkim_selectors.map"), "utf8");
    expect(rotated).toContain("example.test dz23-new");
    expect(rotated).not.toContain("example.test dz23-old");
    expect(await readFile(join(root, "dkim_paths.map"), "utf8")).toContain(
      "example.test.dz23-new.key",
    );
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
