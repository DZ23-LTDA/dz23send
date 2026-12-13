import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { encryptDkimPrivateKey } from "./dkim-key-crypto";
import { createDkimKeyMaterial } from "./owned-dkim-authority";
import {
  materializeActiveDkimKeys,
  reconcilePersistedDkimKeys,
  type PersistedDkimKey,
} from "./rspamd-dkim-materializer";

const masterKey = "fixture-dkim-master-key-with-32-chars";

function persistedKey(state: PersistedDkimKey["state"] = "ACTIVE") {
  const material = createDkimKeyMaterial({
    tenantId: 7,
    domain: "example.test",
    selector: "dz23",
    state,
  });
  return {
    id: "dkim_fixture_1",
    teamId: material.tenantId,
    domainId: 11,
    domain: material.domain,
    selector: material.selector,
    version: material.version,
    state: material.state,
    publicKey: material.publicKeyBase64,
    privateKeyCiphertext: encryptDkimPrivateKey(material.privateKeyPem, masterKey),
    createdAt: material.createdAt,
  } satisfies PersistedDkimKey;
}

async function fixtureRoot() {
  return mkdtemp(join(tmpdir(), "dz23-rspamd-materializer-"));
}

describe("persisted DKIM materializer", () => {
  it("decrypts active records without returning ciphertext", () => {
    const record = persistedKey();
    const [material] = materializeActiveDkimKeys([record], masterKey);

    expect(material).toBeDefined();
    expect(material?.privateKeyPem).toContain("BEGIN PRIVATE KEY");
    expect(material?.privateKeyPem).not.toContain(record.privateKeyCiphertext);
    expect(material?.tenantId).toBe(record.teamId);
    expect(material?.domain).toBe(record.domain);
  });

  it("does not decrypt or materialize pending records", () => {
    const pending = persistedKey("PENDING");
    pending.privateKeyCiphertext = "not-a-ciphertext";

    expect(materializeActiveDkimKeys([pending], masterKey)).toEqual([]);
  });

  it("keeps the previous map when a replacement key cannot decrypt", async () => {
    const root = await fixtureRoot();
    const current = persistedKey();
    await reconcilePersistedDkimKeys(root, [current], masterKey);
    const mapPath = join(root, "dkim_signing.map");
    const before = await readFile(mapPath, "utf8");

    const replacement = {
      ...persistedKey(),
      id: "dkim_fixture_2",
      selector: "dz23-next",
      version: 2,
      privateKeyCiphertext: `${current.privateKeyCiphertext.slice(0, -1)}a`,
    };

    await expect(
      reconcilePersistedDkimKeys(root, [replacement], masterKey),
    ).rejects.toThrow();
    expect(await readFile(mapPath, "utf8")).toBe(before);
  });
});
