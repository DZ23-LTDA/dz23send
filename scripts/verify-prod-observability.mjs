import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const base = await readFile(resolve(root, "docker/prod/compose.yml"), "utf8");
const mailOwn = await readFile(
  resolve(root, "docker/prod/compose.mail-own.yml"),
  "utf8",
);
const assertions = [
  [
    "redis protocol healthcheck",
    /redis:\s[\s\S]*?healthcheck:\s[\s\S]*?valkey-cli[\s\S]*?ping/,
  ],
  [
    "usesend HTTP healthcheck",
    /usesend:\s[\s\S]*?healthcheck:\s[\s\S]*?\/api\/health/,
  ],
  ["MCP HTTP healthcheck", /mcp:\s[\s\S]*?healthcheck:\s[\s\S]*?8787\/health/],
  [
    "usesend waits for healthy Redis",
    /usesend:\s[\s\S]*?redis:\s*\n\s+condition:\s+service_healthy/,
  ],
  [
    "MCP waits for healthy usesend",
    /mcp:\s[\s\S]*?usesend:\s*\n\s+condition:\s+service_healthy/,
  ],
  [
    "mail overlay waits for healthy usesend",
    /usesend:\s*\n\s+condition:\s+service_healthy/,
  ],
];
const failures = [];
for (const [label, pattern] of assertions) {
  const source = label.startsWith("mail overlay") ? mailOwn : base;
  if (!pattern.test(source)) failures.push(label);
}
for (const [name, source] of [
  ["compose.yml", base],
  ["compose.mail-own.yml", mailOwn],
]) {
  if (/\b(?:PASSWORD|SECRET|TOKEN|API_KEY)\s*:\s*(?!\$\{)[^\s#]+/i.test(source))
    failures.push(`${name} contains a literal credential value`);
}
if (failures.length)
  throw new Error(`OPS_OBSERVABILITY_FAILED:${failures.join(",")}`);
console.log(
  `OPS-OBS production contract verified: ${assertions.length} assertions; credential literals absent`,
);
