import { defineConfig, mergeConfig } from "vitest/config";
import baseConfig from "./vitest.config";

export default mergeConfig(
  baseConfig,
  defineConfig({
    test: {
      include: ["src/**/*.integration.test.ts"],
      pool: "forks",
      maxWorkers: 1,
      // Integration fixtures share one Postgres/Valkey instance and several
      // suites reset both resources in beforeEach. Prevent Vitest from
      // running files concurrently and truncating a different suite's data.
      fileParallelism: false,
      // Integration fixtures exercise real Postgres/Valkey and SMTP sockets.
      // Integration fixtures share a real Postgres/Valkey pair. Under the
      // complete 41-file suite, legitimate database resets and worker
      // teardown can exceed the unit-test timeout without being a hang.
      testTimeout: 60_000,
      hookTimeout: 60_000,
      globalSetup: "./src/test/integration/global-setup.ts",
    },
  }),
);
