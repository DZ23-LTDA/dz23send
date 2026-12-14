import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, relative, resolve } from "node:path";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const runtimeRoots = ["apps/web", "apps/inbound", "apps/smtp-server", "apps/mcp-server"];
const forbiddenPackages = /^(?:@resend\/node|resend|improv(?:-)?mx|improvmx)$/i;
const forbiddenRuntimeText = /(?:api\.resend\.com|smtp\.resend\.com|resend\.com|improv(?:-)?mx)/i;
const sourceExtensions = new Set([".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".json"]);
const ignoredDirectories = new Set(["node_modules", ".next", "dist", "build", "coverage"]);

const violations = [];

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (ignoredDirectories.has(entry.name)) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      await walk(path);
      continue;
    }
    if (!sourceExtensions.has(path.slice(path.lastIndexOf(".")))) continue;
    const text = await readFile(path, "utf8");
    if (forbiddenRuntimeText.test(text)) {
      violations.push({ path: relative(root, path), reason: "forbidden relay/provider reference" });
    }
  }
}

for (const runtimeRoot of runtimeRoots) {
  const directory = join(root, runtimeRoot);
  const manifestPath = join(directory, "package.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  for (const section of ["dependencies", "optionalDependencies", "devDependencies"]) {
    for (const dependency of Object.keys(manifest[section] ?? {})) {
      if (forbiddenPackages.test(dependency)) {
        violations.push({ path: relative(root, manifestPath), reason: `forbidden package ${dependency}` });
      }
    }
  }
  await walk(directory);
}

if (violations.length > 0) {
  console.error(JSON.stringify({ violations }, null, 2));
  process.exit(1);
}

console.log(JSON.stringify({ runtimeRoots, forbiddenPackages: ["resend", "@resend/node", "improv-mx", "improvmx"], violations: 0 }));
