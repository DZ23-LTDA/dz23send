import { spawnSync } from "node:child_process";

const composeFile = "docker/testing/compose.yml";
const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const composeProject = process.env.COMPOSE_PROJECT_NAME ?? "unsend-test";
const env = {
  ...process.env,
  COMPOSE_PROJECT_NAME: composeProject,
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

function runCapture(command, args) {
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    env,
    encoding: "utf8",
    shell: process.platform === "win32" && command.endsWith(".cmd"),
  });
  if (result.error) throw result.error;
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

function assertClean() {
  const checks = [
    ["containers", ["compose", "-f", composeFile, "ps", "-aq"]],
    [
      "volumes",
      [
        "volume",
        "ls",
        "-q",
        "--filter",
        `label=com.docker.compose.project=${composeProject}`,
      ],
    ],
    [
      "networks",
      [
        "network",
        "ls",
        "-q",
        "--filter",
        `label=com.docker.compose.project=${composeProject}`,
      ],
    ],
  ];
  const leftovers = [];
  for (const [kind, args] of checks) {
    const result = runCapture("docker", args);
    if (result.status !== 0)
      throw new Error(`TST001_CLEANUP_CHECK_FAILED:${kind}`);
    if (result.stdout.trim()) leftovers.push(`${kind}=${result.stdout.trim()}`);
  }
  if (leftovers.length)
    throw new Error(`TST001_CLEANUP_LEFTOVERS:${leftovers.join(";")}`);
  console.log(
    "TST-001 teardown verified: containers, volumes, and networks removed",
  );
}

if (process.argv.includes("--down")) {
  const status = run("docker", ["compose", "-f", composeFile, "down", "-v"]);
  if (status === 0) assertClean();
  process.exit(status);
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
  status = run(pnpm, [
    "--filter=web",
    "exec",
    "node",
    "scripts/verify-search-fixture.mjs",
  ]);
}

if (status === 0) {
  console.log(
    "TST-001 fixture ready; run `pnpm bootstrap:test:down` after the test session.",
  );
}
process.exit(status);
