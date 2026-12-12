import { spawnSync } from "node:child_process";

const compose = ["compose", "-f", "docker/testing/compose.yml"];
const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    stdio: "inherit",
    shell: process.platform === "win32" && command.endsWith(".cmd"),
  });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

let status = 1;
try {
  status = run("docker", [...compose, "up", "-d", "--wait"]);
  if (status === 0) {
    status = run(pnpm, ["--filter=web", "test:integration:prepare:local"]);
  }
  if (status === 0) {
    status = run(pnpm, ["--filter=web", "test:integration"]);
  }
} finally {
  const teardown = run("docker", [...compose, "down", "-v"]);
  if (status === 0 && teardown !== 0) status = teardown;
}

process.exit(status);
