import { readFile } from "node:fs/promises";

const file = new URL("../docs/dz23/ADR-001-topologia-f0.md", import.meta.url);
const source = await readFile(file, "utf8");
const required = ["T-A:", "T-B:", "T-C:", "25", "587/465", "Autoridade de política/estado", "ARM64"];
const missing = required.filter((term) => !source.includes(term));
if (missing.length > 0) {
  console.error(JSON.stringify({ missing }, null, 2));
  process.exit(1);
}
console.log(JSON.stringify({ candidates: 3, requiredTerms: required.length, missing: 0 }));
