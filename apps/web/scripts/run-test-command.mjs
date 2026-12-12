import { spawnSync } from "node:child_process";

const mode = process.argv[2];
const commands = {
  prepare: ["exec", "prisma", "migrate", "deploy"],
  integration: ["exec", "vitest", "run", "-c", "vitest.integration.config.ts"],
};

if (!Object.hasOwn(commands, mode)) {
  console.error("Usage: node scripts/run-test-command.mjs <prepare|integration>");
  process.exit(2);
}

const env = {
  ...process.env,
  DATABASE_URL:
    process.env.DATABASE_URL ??
    "postgresql://usesend:password@127.0.0.1:54329/usesend_test",
  REDIS_URL: process.env.REDIS_URL ?? "redis://127.0.0.1:6380/15",
};

if (mode === "integration") env.RUN_INTEGRATION = "true";

const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const result = spawnSync(pnpm, commands[mode], {
  cwd: process.cwd(),
  env,
  stdio: "inherit",
  shell: process.platform === "win32",
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
