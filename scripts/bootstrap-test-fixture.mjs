import { spawnSync } from "node:child_process";

const composeFile = "docker/testing/compose.yml";
const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const env = {
  ...process.env,
  DATABASE_URL:
    process.env.DATABASE_URL ??
    "postgresql://usesend:password@127.0.0.1:54329/usesend_test",
  REDIS_URL: process.env.REDIS_URL ?? "redis://127.0.0.1:6380/15",
};

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    env,
    stdio: "inherit",
    shell: process.platform === "win32" && command.endsWith(".cmd"),
  });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

if (process.argv.includes("--down")) {
  process.exit(run("docker", ["compose", "-f", composeFile, "down", "-v"]));
}

let status = run("docker", [
  "compose",
  "-f",
  composeFile,
  "up",
  "-d",
  "--wait",
]);
if (status === 0) {
  status = run(pnpm, ["--filter=web", "test:integration:prepare:local"]);
}
if (status === 0) {
  status = run(pnpm, [
    "--filter=web",
    "exec",
    "node",
    "scripts/seed-search-fixture.mjs",
  ]);
}

if (status === 0) {
  console.log(
    "TST-001 fixture ready; run `pnpm bootstrap:test:down` after the test session.",
  );
}
process.exit(status);
