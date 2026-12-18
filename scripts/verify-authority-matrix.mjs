import { readFile } from "node:fs/promises";

const file = new URL("../docs/dz23/AUTHORITY-MATRIX.md", import.meta.url);
const source = await readFile(file, "utf8");
const rows = source
  .split("\n")
  .filter((line) => line.startsWith("| ") && !/^\|\s*:?-{3,}/.test(line))
  .slice(1)
  .map((line) =>
    line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim()),
  );

const required = [
  "Terminação TLS SMTP",
  "SPF check",
  "DKIM sign/verify",
  "DMARC eval",
  "ARC seal",
  "SRS rewrite",
  "Spam score",
  "AV scan",
  "Quota reserve",
  "RCPT validation",
  "Routing decision",
  "Spool durability",
  "Event emission",
  "Suppression",
  "Billing",
];

const functions = rows.map((row) => row[0]);
const duplicates = functions.filter(
  (name, index) => functions.indexOf(name) !== index,
);
const missing = required.filter((name) => !functions.includes(name));
const malformed = rows.filter(
  (row) =>
    row.length !== 7 || row.slice(0, 6).some((cell) => cell.length === 0),
);

if (duplicates.length || missing.length || malformed.length !== 0) {
  console.error(JSON.stringify({ duplicates, missing, malformed }, null, 2));
  process.exit(1);
}

console.log(
  JSON.stringify({
    functions: functions.length,
    required: required.length,
    duplicates: 0,
    missing: 0,
    malformed: 0,
  }),
);
