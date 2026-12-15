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
      // Keep the default unit-test timeout from racing their teardown.
      testTimeout: 30_000,
      hookTimeout: 30_000,
    },
  }),
);
