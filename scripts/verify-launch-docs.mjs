import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const required = [
  [
    "onboarding",
    "docs/dz23/ONBOARDING-DZ23SEND.md",
    [
      "DNS",
      "SMTP",
      "IMAP",
      "JMAP",
      "MCP",
      "Cloudflare",
      "Route 53",
      "GoDaddy",
      "Namecheap",
      "/jmap/session",
      "587",
      "993",
    ],
  ],
  [
    "runbook",
    "docs/dz23/RUNBOOK-OPERACAO-DZ23SEND.md",
    ["Triagem", "Escalonamento", "rollback", "evidência"],
  ],
  [
    "changelog",
    "docs/dz23/CHANGELOG-DZ23SEND.md",
    ["Added", "Changed", "Fixed", "Security"],
  ],
  ["evidence", "docs/dz23/COM-004-EVIDENCE.md", ["COM-004", "Limitações"]],
  [
    "status",
    "apps/web/src/app/status/page.tsx",
    [
      "Status operacional",
      "Inbox",
      "security.txt",
      "export default function StatusPage",
      'href="/.well-known/security.txt"',
    ],
  ],
  [
    "disclosure",
    "apps/web/public/.well-known/security.txt",
    ["Contact:", "Policy:", "Preferred-Languages:"],
  ],
];

for (const [name, relativePath, markers] of required) {
  let source;
  try {
    source = await readFile(resolve(root, relativePath), "utf8");
  } catch {
    throw new Error(`LAUNCH_DOCS_MISSING:${name}:${relativePath}`);
  }
  for (const marker of markers) {
    if (!source.toLowerCase().includes(marker.toLowerCase())) {
      throw new Error(`LAUNCH_DOCS_MARKER_MISSING:${name}:${marker}`);
    }
  }
}

console.log(`launch documentation verified: ${required.length} artifacts`);
