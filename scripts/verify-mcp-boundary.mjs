import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, relative, resolve } from "node:path";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const sourceRoot = join(root, "apps/mcp-server/src");
const sourceExtensions = new Set([".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx"]);
const ignoredDirectories = new Set(["node_modules", "dist", "coverage"]);

// MCP is an API client/control plane. It must not acquire a second authority
// by importing the database, queue, filesystem, or mail infrastructure.
const forbiddenModulePatterns = [
  { name: "Prisma", pattern: /^(?:@prisma\/|prisma$)/i },
  { name: "Redis/Valkey", pattern: /^(?:redis|ioredis)(?:\/|$)/i },
  { name: "filesystem", pattern: /^(?:node:fs(?:\/|$)|fs(?:\/|$)|fs\/promises$)/i },
  { name: "process execution", pattern: /^(?:node:child_process|child_process)$/i },
  { name: "SMTP/IMAP client", pattern: /^(?:nodemailer|imapflow|smtp-server)(?:\/|$)/i },
  { name: "mail infrastructure", pattern: /(?:stalwart|postfix|jmap|imap)/i },
];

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

    const lines = (await readFile(path, "utf8")).split(/\r?\n/);
    lines.forEach((line, index) => {
      const matches = [
        line.match(/^\s*(?:import|export).*?\sfrom\s*["']([^"']+)["']/),
        line.match(/\b(?:require|import)\s*\(\s*["']([^"']+)["']\s*\)/),
      ].filter(Boolean);
      for (const match of matches) {
        const moduleName = match[1];
        const rule = forbiddenModulePatterns.find(({ pattern }) =>
          pattern.test(moduleName),
        );
        if (rule) {
          violations.push({
            path: relative(root, path),
            line: index + 1,
            module: moduleName,
            reason: `direct ${rule.name} import`,
          });
        }
      }
    });
  }
}

await walk(sourceRoot);

if (violations.length > 0) {
  console.error(JSON.stringify({ sourceRoot: relative(root, sourceRoot), violations }, null, 2));
  process.exit(1);
}

console.log(
  JSON.stringify({
    sourceRoot: relative(root, sourceRoot),
    forbiddenBoundaries: forbiddenModulePatterns.map(({ name }) => name),
    violations: 0,
  }),
);
