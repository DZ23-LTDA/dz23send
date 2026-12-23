import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const compose = await readFile(
  resolve(root, "docker/prod/compose.yml"),
  "utf8",
);
const required = [
  ["postgres", "POSTGRES_MEMORY_LIMIT"],
  ["redis", "REDIS_MEMORY_LIMIT"],
  ["rustfs", "RUSTFS_MEMORY_LIMIT"],
  ["rustfs-init", "RUSTFS_INIT_MEMORY_LIMIT"],
  ["usesend", "USESEND_MEMORY_LIMIT"],
  ["mcp", "MCP_MEMORY_LIMIT"],
];
const failures = [];

for (const [service, variable] of required) {
  const block = compose.match(
    new RegExp(
      `^  ${service}:\\n([\\s\\S]*?)(?=^  [A-Za-z0-9_-]+:|^volumes:)`,
      "m",
    ),
  )?.[1];
  if (!block) {
    failures.push(`${service}:missing-service`);
    continue;
  }
  const expected = new RegExp(
    "^    mem_limit: \\$\\{" + variable + ":-[^}]+\\}$",
    "m",
  );
  if (!expected.test(block))
    failures.push(`${service}:missing-configurable-mem-limit`);
}

if (failures.length) {
  throw new Error(`PROD_RESOURCE_BUDGET_FAILED:${failures.join(",")}`);
}

console.log(
  `Production resource contract verified: ${required.length} services have finite configurable mem_limit values`,
);
