import test from "node:test";
import assert from "node:assert/strict";
import { verifyContainerHardening } from "./verify-container-hardening.mjs";

const dockerfiles = {
  "runtime.Dockerfile": "FROM node:24\nUSER node\n",
};
const hardened = `services:\n  app:\n    image: registry.example/app@sha256:${"a".repeat(64)}\n    security_opt:\n      - no-new-privileges:true\n    cap_drop:\n      - ALL\n`;

test("accepts a fully hardened service and non-root runtime", () => {
  assert.deepEqual(
    verifyContainerHardening({
      composeSources: { "compose.yml": hardened },
      dockerfileSources: dockerfiles,
    }),
    { composeFiles: 1, dockerfiles: 1 },
  );
});

test("rejects a service that loses the capability drop", () => {
  assert.throws(
    () =>
      verifyContainerHardening({
        composeSources: {
          "compose.yml": hardened.replace("    cap_drop:\n      - ALL\n", ""),
        },
        dockerfileSources: dockerfiles,
      }),
    /missing cap_drop ALL/,
  );
});

test("rejects privileged and host-network services", () => {
  assert.throws(
    () =>
      verifyContainerHardening({
        composeSources: {
          "compose.yml": `${hardened}    privileged: true\n    network_mode: host\n`,
        },
        dockerfileSources: dockerfiles,
      }),
    /privileged=true[\s\S]*host network|host network[\s\S]*privileged=true/,
  );
});

test("rejects a runtime without an explicit non-root user", () => {
  assert.throws(
    () =>
      verifyContainerHardening({
        composeSources: { "compose.yml": hardened },
        dockerfileSources: { "runtime.Dockerfile": "FROM node:24\n" },
      }),
    /no explicit non-root USER/,
  );
});
