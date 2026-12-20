import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const repoFiles = [
  "docs/dz23/CHANGE-CONTROL.md",
  "docs/dz23/OWNER-DECISIONS.md",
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

const ownerDecisions = await readFile(
  resolve(root, "docs/dz23/OWNER-DECISIONS.md"),
  "utf8",
);

const semanticChecks = [
  [
    "control must point to V8 for MCP supersession",
    /PLANO-MESTRE-DZ23SEND-V8\.md.*supersede exclusivamente.*MCP/is.test(
      control,
    ),
  ],
  [
    "control must preserve matrix-based status",
    /MATRIZ-DZ23SEND-V7\.csv.*base.*requisitos|matriz V7 permanece autoridade de status/is.test(
      control,
    ),
  ],
  [
    "owner decisions must record operational MCP scope",
    /MCP tenant-scoped.*consultem, criem e configurem.*Send, Forward e Mailbox/is.test(
      ownerDecisions,
    ),
  ],
  [
    "owner decisions must retain pending questions",
    /Q01[\s\S]*PENDENTE/i.test(ownerDecisions),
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
  `change control verified: ${repoFiles.length} repository sources, ${requiredMarkers.length} referenced markers, ${semanticChecks.length} semantic checks`,
);
