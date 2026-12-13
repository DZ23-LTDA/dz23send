import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { encryptDkimPrivateKey } from "./dkim-key-crypto";
import { createDkimKeyMaterial } from "./owned-dkim-authority";
import { reconcileTeamDkimKeys } from "./rspamd-dkim-runtime";

const masterKey = "fixture-dkim-master-key-with-32-chars";

async function fixtureRoot() {
  return mkdtemp(join(tmpdir(), "dz23-rspamd-runtime-"));
}

describe("Rspamd DKIM runtime boundary", () => {
  it("queries one tenant and returns no private material", async () => {
    const root = await fixtureRoot();
    const material = createDkimKeyMaterial({
      tenantId: 7,
      domain: "tenant.example.test",
      state: "ACTIVE",
    });
    const findMany = vi.fn().mockResolvedValue([
      {
        id: "dkim_runtime_1",
        teamId: 7,
        domainId: 17,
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

    const runtimeDb = { dkimKey: { findMany } } as unknown as Parameters<
      typeof reconcileTeamDkimKeys
    >[0];
    const result = await reconcileTeamDkimKeys(
      runtimeDb,
      root,
      7,
      masterKey,
    );

    expect(findMany).toHaveBeenCalledWith({
      where: { teamId: 7 },
      include: { domain: { select: { name: true } } },
      orderBy: [{ domainId: "asc" }, { version: "asc" }],
    });
    expect(result[0]).not.toHaveProperty("privateKeyPem");
    expect(result[0]).not.toHaveProperty("privateKeyCiphertext");
    await expect(
      readFile(result[0]!.keyPath, "utf8"),
    ).resolves.toContain("BEGIN PRIVATE KEY");
  });

  it("rejects an invalid tenant before querying persistence", async () => {
    const findMany = vi.fn();
    await expect(
      reconcileTeamDkimKeys(
        { dkimKey: { findMany } } as unknown as Parameters<
          typeof reconcileTeamDkimKeys
        >[0],
        "/tmp/dkim",
        0,
        masterKey,
      ),
    ).rejects.toThrow("Invalid DKIM team");
    expect(findMany).not.toHaveBeenCalled();
  });
});
