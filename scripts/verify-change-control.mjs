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
  "PLANO-MESTRE-DZ23SEND-V7.md",
  "MATRIZ-DZ23SEND-V7.csv",
  "supersedido",
  "arquiv",
  "rollback",
  "revisão independente",
];

const missing = requiredMarkers.filter((marker) => !control.includes(marker));
if (missing.length > 0) {
  throw new Error(`CHANGE_CONTROL_MISSING:${missing.join(",")}`);
}

console.log(
  `change control verified: ${repoFiles.length} versioned sources, ${requiredMarkers.length} markers`,
);
