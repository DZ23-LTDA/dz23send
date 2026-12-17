import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "~/server/db";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
} from "~/test/integration/helpers";
import { encryptDkimPrivateKey } from "./dkim-key-crypto";
import { createDkimKeyMaterial } from "./owned-dkim-authority";
import {
  reconcilePersistedDkimKeys,
  type PersistedDkimKey,
} from "./rspamd-dkim-materializer";
import { reconcileAndVerifyTeamDkimKeys } from "./rspamd-dkim-reloader";
import { reconcileTeamDkimKeys } from "./rspamd-dkim-runtime";

const describeIntegration = integrationEnabled ? describe : describe.skip;
const masterKey = "fixture-dkim-master-key-with-32-chars";

async function fixtureRoot() {
  return mkdtemp(join(tmpdir(), "dz23-rspamd-dkim-db-"));
}

function persistedRecord(
  row: {
    id: string;
    teamId: number;
    domainId: number;
    selector: string;
    version: number;
    state: "PENDING" | "ACTIVE" | "RETIRED";
    publicKey: string;
    privateKeyCiphertext: string;
    createdAt: Date;
  },
  domain: string,
): PersistedDkimKey {
  return { ...row, domain };
}

describeIntegration("persisted DKIM materializer with Postgres", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeIntegrationConnections();
  });

  it("loads DkimKey rows and rotates without retiring the old key first", async () => {
    const root = await fixtureRoot();
    const team = await createTeam({ name: "DKIM materializer integration" });
    const domain = await db.domain.create({
      data: {
        teamId: team.id,
        name: "integration.example.test",
        publicKey: "fixture-domain-public-key",
      },
    });
    const first = createDkimKeyMaterial({
      tenantId: team.id,
      domain: domain.name,
      selector: "dz23-old",
      version: 1,
      state: "ACTIVE",
    });
    const firstRow = await db.dkimKey.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        selector: first.selector,
        version: first.version,
        state: "ACTIVE",
        publicKey: first.publicKeyBase64,
        privateKeyCiphertext: encryptDkimPrivateKey(
          first.privateKeyPem,
          masterKey,
        ),
        activatedAt: new Date(),
      },
    });

    const load = async () =>
      db.dkimKey.findMany({
        where: { teamId: team.id, domainId: domain.id },
        include: { domain: { select: { name: true } } },
        orderBy: { version: "asc" },
      });
    const records = async () =>
      (await load()).map(({ domain: loadedDomain, ...row }) =>
        persistedRecord(row, loadedDomain.name),
      );

    await reconcilePersistedDkimKeys(root, await records(), masterKey);
    const initialMap = await readFile(join(root, "dkim_selectors.map"), "utf8");
    expect(initialMap).toContain("integration.example.test dz23-old");

    const next = createDkimKeyMaterial({
      tenantId: team.id,
      domain: domain.name,
      selector: "dz23-new",
      version: 2,
      state: "ACTIVE",
    });
    await db.dkimKey.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        selector: next.selector,
        version: next.version,
        state: "ACTIVE",
        publicKey: next.publicKeyBase64,
        privateKeyCiphertext: encryptDkimPrivateKey(
          next.privateKeyPem,
          masterKey,
        ),
        activatedAt: new Date(),
      },
    });

    await reconcilePersistedDkimKeys(root, await records(), masterKey);
    const overlapMap = await readFile(join(root, "dkim_selectors.map"), "utf8");
    expect(overlapMap).toContain("integration.example.test dz23-new");
    expect(overlapMap).not.toContain("integration.example.test dz23-old");
    await expect(
      readFile(
        join(
          root,
          "dkim",
          String(team.id),
          "integration.example.test.dz23-old.key",
        ),
        "utf8",
      ),
    ).resolves.toContain("BEGIN PRIVATE KEY");

    await db.dkimKey.update({
      where: { id: firstRow.id },
      data: { state: "RETIRED", retiredAt: new Date() },
    });
    await reconcilePersistedDkimKeys(root, await records(), masterKey);
    const rotatedMap = await readFile(join(root, "dkim_selectors.map"), "utf8");
    expect(rotatedMap).not.toContain("integration.example.test dz23-old");
    expect(rotatedMap).toContain("integration.example.test dz23-new");
  });

  it("reconciles only the requested tenant from the Prisma boundary", async () => {
    const root = await fixtureRoot();
    const team = await createTeam({ name: "DKIM runtime tenant A" });
    const otherTeam = await createTeam({ name: "DKIM runtime tenant B" });
    const domain = await db.domain.create({
      data: {
        teamId: team.id,
        name: "tenant-a.example.test",
        publicKey: "fixture-domain-public-key-a",
      },
    });
    const otherDomain = await db.domain.create({
      data: {
        teamId: otherTeam.id,
        name: "tenant-b.example.test",
        publicKey: "fixture-domain-public-key-b",
      },
    });
    for (const [owner, ownerDomain] of [
      [team, domain],
      [otherTeam, otherDomain],
    ] as const) {
      const material = createDkimKeyMaterial({
        tenantId: owner.id,
        domain: ownerDomain.name,
        state: "ACTIVE",
      });
      await db.dkimKey.create({
        data: {
          teamId: owner.id,
          domainId: ownerDomain.id,
          selector: material.selector,
          version: material.version,
          state: "ACTIVE",
          publicKey: material.publicKeyBase64,
          privateKeyCiphertext: encryptDkimPrivateKey(
            material.privateKeyPem,
            masterKey,
          ),
          activatedAt: new Date(),
        },
      });
    }

    await reconcileTeamDkimKeys(db, root, team.id, masterKey);
    const selectorMap = await readFile(
      join(root, "dkim_selectors.map"),
      "utf8",
    );
    expect(selectorMap).toContain("tenant-a.example.test dz23");
    expect(selectorMap).not.toContain("tenant-b.example.test");
  });

  it("proves refresh and healthcheck after a persisted key rotation", async () => {
    const root = await fixtureRoot();
    const team = await createTeam({
      name: "DKIM refresh rotation integration",
    });
    const domain = await db.domain.create({
      data: {
        teamId: team.id,
        name: "refresh.example.test",
        publicKey: "fixture-domain-public-key-refresh",
      },
    });
    const first = createDkimKeyMaterial({
      tenantId: team.id,
      domain: domain.name,
      selector: "refresh-old",
      version: 1,
      state: "ACTIVE",
    });
    const firstRow = await db.dkimKey.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        selector: first.selector,
        version: first.version,
        state: "ACTIVE",
        publicKey: first.publicKeyBase64,
        privateKeyCiphertext: encryptDkimPrivateKey(
          first.privateKeyPem,
          masterKey,
        ),
        activatedAt: new Date(),
      },
    });
    const reloader = {
      refresh: vi.fn().mockResolvedValue(undefined),
      healthcheck: vi.fn().mockResolvedValue(true),
    };

    await reconcileAndVerifyTeamDkimKeys(
      db,
      root,
      team.id,
      masterKey,
      reloader,
    );
    const next = createDkimKeyMaterial({
      tenantId: team.id,
      domain: domain.name,
      selector: "refresh-new",
      version: 2,
      state: "ACTIVE",
    });
    await db.dkimKey.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        selector: next.selector,
        version: next.version,
        state: "ACTIVE",
        publicKey: next.publicKeyBase64,
        privateKeyCiphertext: encryptDkimPrivateKey(
          next.privateKeyPem,
          masterKey,
        ),
        activatedAt: new Date(),
      },
    });
    await db.dkimKey.update({
      where: { id: firstRow.id },
      data: { state: "RETIRED", retiredAt: new Date() },
    });

    const result = await reconcileAndVerifyTeamDkimKeys(
      db,
      root,
      team.id,
      masterKey,
      reloader,
    );

    expect(result.refreshed).toBe(true);
    expect(reloader.refresh).toHaveBeenCalledTimes(2);
    expect(reloader.healthcheck).toHaveBeenCalledTimes(2);
    const selectorMap = await readFile(
      join(root, "dkim_selectors.map"),
      "utf8",
    );
    const pathMap = await readFile(join(root, "dkim_paths.map"), "utf8");
    expect(selectorMap).toContain("refresh.example.test refresh-new");
    expect(selectorMap).not.toContain("refresh.example.test refresh-old");
    expect(pathMap).toContain("refresh.example.test.refresh-new.key");
  });
});
