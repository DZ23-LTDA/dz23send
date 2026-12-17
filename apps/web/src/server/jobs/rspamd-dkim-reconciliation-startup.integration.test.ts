import { createServer, type Server } from "node:http";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { env } from "~/env";
import { db } from "~/server/db";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
  resetRedis,
} from "~/test/integration/helpers";
import { encryptDkimPrivateKey } from "../mail/dkim-key-crypto";
import { createDkimKeyMaterial } from "../mail/owned-dkim-authority";

const describeIntegration = integrationEnabled ? describe : describe.skip;
const masterKey = "fixture-dkim-startup-master-key-with-32-chars";

async function listen(server: Server) {
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  );
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("DKIM controller fixture did not bind");
  }
  return address.port;
}

async function waitFor(read: () => Promise<boolean>) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await read()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Timed out waiting for startup DKIM reconciliation");
}

describeIntegration("DKIM reconciliation startup worker", () => {
  let controller: Server | undefined;

  beforeEach(async () => {
    await resetDatabase();
    await resetRedis();
  });

  afterAll(async () => {
    controller?.close();
    await closeIntegrationConnections();
  });

  it("consumes the startup job from Valkey and materializes the persisted key", async () => {
    const root = await mkdtemp(join(tmpdir(), "dz23-dkim-startup-worker-"));
    let statRequests = 0;
    let pingRequests = 0;
    const controllerPassword = "fixture-controller-password";

    controller = createServer((request, response) => {
      expect(request.headers.password).toBe(controllerPassword);
      if (request.url === "/stat") statRequests += 1;
      if (request.url === "/ping") pingRequests += 1;
      response.statusCode =
        request.url === "/stat" || request.url === "/ping" ? 200 : 404;
      response.end("{}");
    });
    const controllerPort = await listen(controller);

    const team = await createTeam({ name: "DKIM startup integration" });
    const domain = await db.domain.create({
      data: {
        teamId: team.id,
        name: "startup.example.test",
        publicKey: "fixture-domain-public-key-startup",
      },
    });
    const key = createDkimKeyMaterial({
      tenantId: team.id,
      domain: domain.name,
      selector: "startup",
      version: 1,
      state: "ACTIVE",
    });
    await db.dkimKey.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        selector: key.selector,
        version: key.version,
        state: "ACTIVE",
        publicKey: key.publicKeyBase64,
        privateKeyCiphertext: encryptDkimPrivateKey(
          key.privateKeyPem,
          masterKey,
        ),
        activatedAt: new Date(),
      },
    });

    const runtimeEnv = env as unknown as Record<string, unknown>;
    const previous = {
      masterKey: runtimeEnv.DZ23_DKIM_MASTER_KEY,
      root: runtimeEnv.DZ23_RSPAMD_DKIM_ROOT,
      url: runtimeEnv.DZ23_RSPAMD_CONTROLLER_URL,
      password: runtimeEnv.DZ23_RSPAMD_CONTROLLER_PASSWORD,
    };
    runtimeEnv.DZ23_DKIM_MASTER_KEY = masterKey;
    runtimeEnv.DZ23_RSPAMD_DKIM_ROOT = root;
    runtimeEnv.DZ23_RSPAMD_CONTROLLER_URL = `http://127.0.0.1:${controllerPort}`;
    runtimeEnv.DZ23_RSPAMD_CONTROLLER_PASSWORD = controllerPassword;

    try {
      await import("./rspamd-dkim-reconciliation-job");
      await waitFor(async () => {
        const selectorMap = await readFile(
          join(root, "dkim_selectors.map"),
          "utf8",
        ).catch(() => "");
        return (
          selectorMap.includes(`${domain.name} ${key.selector}`) &&
          statRequests > 0 &&
          pingRequests > 0
        );
      });

      await access(
        join(
          root,
          "dkim",
          String(team.id),
          `${domain.name}.${key.selector}.key`,
        ),
      );
      const selectorMap = await readFile(
        join(root, "dkim_selectors.map"),
        "utf8",
      );
      const pathMap = await readFile(join(root, "dkim_paths.map"), "utf8");
      const keyPath = join(
        root,
        "dkim",
        String(team.id),
        `${domain.name}.${key.selector}.key`,
      );
      expect(selectorMap).toContain(`${domain.name} ${key.selector}`);
      expect(pathMap).toContain(`${domain.name} ${keyPath}`);
      expect(statRequests).toBeGreaterThan(0);
      expect(pingRequests).toBeGreaterThan(0);
    } finally {
      const job = await import("./rspamd-dkim-reconciliation-job");
      await job.closeRspamdDkimReconciliationJob();
      runtimeEnv.DZ23_DKIM_MASTER_KEY = previous.masterKey;
      runtimeEnv.DZ23_RSPAMD_DKIM_ROOT = previous.root;
      runtimeEnv.DZ23_RSPAMD_CONTROLLER_URL = previous.url;
      runtimeEnv.DZ23_RSPAMD_CONTROLLER_PASSWORD = previous.password;
      await rm(root, { recursive: true, force: true });
    }

    console.log(
      `EVIDENCE: startup DKIM job consumed from Valkey; team=${team.id} domain=${domain.name} selector=${key.selector} statRequests=${statRequests} pingRequests=${pingRequests}`,
    );
  });
});
