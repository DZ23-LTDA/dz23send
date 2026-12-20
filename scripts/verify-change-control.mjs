import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const repoFiles = [
  "docs/dz23/CHANGE-CONTROL.md",
  "docs/dz23/OWNER-DECISIONS.md",
  "../GOAL-DZ23SEND-V6.txt",
  "../GOAL-DZ23SEND-V7.txt",
  "../PLANO-MESTRE-DZ23SEND-V7.md",
  "../PLANO-MESTRE-DZ23SEND-V8.md",
  "../MATRIZ-DZ23SEND-V7.csv",
];

for (const relativePath of repoFiles) {
  await access(resolve(root, relativePath));
}
const control = await readFile(
  resolve(root, "docs/dz23/CHANGE-CONTROL.md"),
  "utf8",
);
const requiredMarkers = [
  "OWNER-DECISIONS.md",
  "GOAL-DZ23SEND-V6.txt",
  "GOAL-DZ23SEND-V7.txt",
  "PLANO-MESTRE-DZ23SEND-V7.md",
  "PLANO-MESTRE-DZ23SEND-V8.md",
  "MATRIZ-DZ23SEND-V7.csv",
  "supersed",
  "arquiv",
  "rollback",
  "revisão independente",
  "MCP",
];

const missing = requiredMarkers.filter((marker) => !control.includes(marker));
if (missing.length > 0) {
  throw new Error(`CHANGE_CONTROL_MISSING:${missing.join(",")}`);
}

const [v7Plan, v8Plan, v7Goal] = await Promise.all([
  readFile(resolve(root, "../PLANO-MESTRE-DZ23SEND-V7.md"), "utf8"),
  readFile(resolve(root, "../PLANO-MESTRE-DZ23SEND-V8.md"), "utf8"),
  readFile(resolve(root, "../GOAL-DZ23SEND-V7.txt"), "utf8"),
]);

const semanticChecks = [
  [
    "V7 plan must point to V8 for MCP supersession",
    /PLANO-MESTRE-DZ23SEND-V8\.md/i.test(v7Plan),
  ],
  [
    "V8 must supersede only the MCP scope",
    /supersede somente.*MCP|supersede somente as decis[õo]es de escopo.*MCP/i.test(
      v8Plan,
    ),
  ],
  [
    "V7 goal must identify itself as a V6 MCP addendum",
    /supersede exclusivamente.*MCP.*GOAL-DZ23SEND-V6/i.test(v7Goal),
  ],
  [
    "V7 goal must preserve matrix-based status",
    /status\s+continua\s+baseado\s+na\s+matriz/i.test(v7Goal),
  ],
];
const failedSemanticChecks = semanticChecks
  .filter(([, passed]) => !passed)
  .map(([name]) => name);
if (failedSemanticChecks.length > 0) {
  throw new Error(
    `CHANGE_CONTROL_SEMANTICS_MISSING:${failedSemanticChecks.join(",")}`,
  );
}

console.log(
  `change control verified: ${repoFiles.length} versioned sources, ${requiredMarkers.length} markers, ${semanticChecks.length} semantic checks`,
);
