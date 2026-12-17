import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { encryptDkimPrivateKey } from "./dkim-key-crypto";
import { createDkimKeyMaterial } from "./owned-dkim-authority";
import { reconcileAndVerifyTeamDkimKeys } from "./rspamd-dkim-reloader";
import {
  rspamdKeyPath,
  rspamdPathMapPath,
  rspamdSelectorMapPath,
} from "./rspamd-dkim-sync";

const masterKey = "fixture-dkim-master-key-with-32-chars";

async function fixtureRoot() {
  return mkdtemp(join(tmpdir(), "dz23-rspamd-reloader-"));
}

function dbForFixture() {
  const material = createDkimKeyMaterial({
    tenantId: 7,
    domain: "reload.example.test",
    state: "ACTIVE",
  });
  const findMany = vi.fn().mockResolvedValue([
    {
      id: "dkim_reload_1",
      teamId: 7,
      domainId: 19,
      selector: material.selector,
      version: material.version,
      state: "ACTIVE",
      publicKey: material.publicKeyBase64,
      privateKeyCiphertext: encryptDkimPrivateKey(
        material.privateKeyPem,
        masterKey,
      ),
      createdAt: new Date(material.createdAt),
      activatedAt: new Date(material.createdAt),
      retiredAt: null,
      domain: { name: material.domain },
    },
  ]);
  return {
    db: { dkimKey: { findMany } } as never,
    privateKey: material.privateKeyPem,
    material,
  };
}

describe("Rspamd DKIM refresh boundary", () => {
  it("returns success only after refresh and healthcheck", async () => {
    const root = await fixtureRoot();
    const fixture = dbForFixture();
    const reloader = {
      refresh: vi.fn().mockResolvedValue(undefined),
      healthcheck: vi.fn().mockResolvedValue(true),
    };

    const result = await reconcileAndVerifyTeamDkimKeys(
      fixture.db,
      root,
      7,
      masterKey,
      reloader,
    );

    expect(result).toMatchObject({ syncedKeys: 1, refreshed: true });
    expect(reloader.refresh).toHaveBeenCalledOnce();
    expect(reloader.healthcheck).toHaveBeenCalledOnce();
    expect(result.files[0]).not.toHaveProperty("privateKeyPem");
    await expect(readFile(result.files[0]!.keyPath, "utf8")).resolves.toBe(
      fixture.privateKey,
    );
  });

  it("fails closed when refresh fails and never calls healthcheck", async () => {
    const root = await fixtureRoot();
    const fixture = dbForFixture();
    const reloader = {
      refresh: vi.fn().mockRejectedValue(new Error("refresh refused")),
      healthcheck: vi.fn(),
    };

    await expect(
      reconcileAndVerifyTeamDkimKeys(fixture.db, root, 7, masterKey, reloader),
    ).rejects.toThrow("apply failed closed: refresh refused");
    expect(reloader.healthcheck).not.toHaveBeenCalled();
  });

  it("fails closed when healthcheck is false", async () => {
    const root = await fixtureRoot();
    const fixture = dbForFixture();
    await mkdir(join(root, "dkim"), { recursive: true });
    await writeFile(rspamdSelectorMapPath(root), "previous.example selector\n");
    await writeFile(
      rspamdPathMapPath(root),
      "previous.example /previous.key\n",
    );
    const reloader = {
      refresh: vi.fn().mockResolvedValue(undefined),
      healthcheck: vi.fn().mockResolvedValue(false),
    };

    await expect(
      reconcileAndVerifyTeamDkimKeys(fixture.db, root, 7, masterKey, reloader),
    ).rejects.toThrow(
      "apply failed closed: Rspamd healthcheck failed after refresh",
    );
    await expect(readFile(rspamdSelectorMapPath(root), "utf8")).resolves.toBe(
      "previous.example selector\n",
    );
    await expect(readFile(rspamdPathMapPath(root), "utf8")).resolves.toBe(
      "previous.example /previous.key\n",
    );
    await expect(
      readFile(rspamdKeyPath(root, fixture.material)),
    ).rejects.toMatchObject({ code: "ENOENT" });
  });
});
