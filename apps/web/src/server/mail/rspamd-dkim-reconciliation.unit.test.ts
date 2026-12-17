import { describe, expect, it, vi } from "vitest";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encryptDkimPrivateKey } from "./dkim-key-crypto";
import { createDkimKeyMaterial } from "./owned-dkim-authority";
import { reconcileAllActiveDkimKeys } from "./rspamd-dkim-reconciliation";

describe("Rspamd DKIM reconciliation", () => {
  it("reconciles each active team once in stable order", async () => {
    const findMany = vi.fn().mockResolvedValue([{ teamId: 7 }, { teamId: 12 }]);
    const material = createDkimKeyMaterial({
      tenantId: 7,
      domain: "team.example.test",
      state: "ACTIVE",
    });
    findMany
      .mockReset()
      .mockResolvedValueOnce([{ teamId: 7 }, { teamId: 12 }])
      .mockResolvedValue([
        {
          id: "dkim_reconciliation_1",
          teamId: 7,
          domainId: 19,
          selector: material.selector,
          version: material.version,
          state: "ACTIVE",
          publicKey: material.publicKeyBase64,
          privateKeyCiphertext: encryptDkimPrivateKey(
            material.privateKeyPem,
            "fixture-dkim-master-key-with-32-chars",
          ),
          createdAt: new Date(material.createdAt),
          domain: { name: material.domain },
        },
      ]);
    const refresh = vi.fn().mockResolvedValue(undefined);
    const healthcheck = vi.fn().mockResolvedValue(true);
    const db = { dkimKey: { findMany } } as never;

    const results = await reconcileAllActiveDkimKeys(
      db,
      await mkdtemp(join(tmpdir(), "dz23-rspamd-reconciliation-")),
      "fixture-dkim-master-key-with-32-chars",
      { refresh, healthcheck },
    );

    expect(findMany).toHaveBeenCalledWith({
      where: { state: "ACTIVE" },
      select: { teamId: true },
      distinct: ["teamId"],
      orderBy: { teamId: "asc" },
    });
    expect(results).toHaveLength(2);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(healthcheck).toHaveBeenCalledTimes(2);
  });
});
