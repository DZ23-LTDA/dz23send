import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const relativePath = "docs/dz23/OPS-009-RUNBOOKS.md";
const source = await readFile(resolve(root, relativePath), "utf8");

const runbooks = [
  "RB-01 — Incidente geral",
  "RB-02 — Reputação, bounce ou complaint",
  "RB-03 — Fila saturada",
  "RB-04 — Disco cheio",
  "RB-05 — Restore",
  "RB-06 — Rotação DKIM",
  "RB-07 — Suspensão de tenant",
  "RB-08 — Outage de dependência",
  "RB-09 — Migração MX",
  "RB-10 — Rollback de mudança",
];
const requiredSections = [
  "## Guardrails comuns",
  "## Matriz de resposta",
  "## Procedimentos",
  "## Registro de ensaio",
  "## Lacunas atuais",
  "pré-condição",
  "rollback",
  "evidência",
];
const missing = [...runbooks, ...requiredSections].filter(
  (marker) => !source.toLowerCase().includes(marker.toLowerCase()),
);

if (missing.length > 0) {
  throw new Error(`OPS_RUNBOOKS_INCOMPLETE:${missing.join(",")}`);
}
if (/\b(password|token|secret|api[_ -]?key)\s*[:=]\s*[^<$`\s]+/i.test(source)) {
  throw new Error("OPS_RUNBOOKS_POSSIBLE_SECRET");
}

console.log(
  `OPS-009 structure verified: ${runbooks.length} runbooks, ${requiredSections.length} required markers`,
);
