import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";

const files = execFileSync(
  "git",
  ["ls-files", "-co", "--exclude-standard", "-z"],
  { encoding: "utf8" },
)
  .split("\0")
  .filter(Boolean);
const forbiddenPath =
  /(?:^|\/)(?:\.env(?:\.|$)|secrets?|credentials?)(?:\/|$)|\.(?:pem|key|p12|pfx|kdbx|sql|dump|bak|log)$/i;
const secretLiteral =
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]{40,}-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9_]{20,}/;
const approvedFixture =
  /(?:^|\\|\/)__fixtures__(?:\\|\/)|(?:^|\\|\/)prisma(?:\\|\/)migrations(?:\\|\/)|(?:^|\\|\/)seed_dashboard\.sql$|dkim-key-crypto\.unit\.test\.ts$/i;
const forbiddenPaths = [];
const secretPaths = [];
await Promise.all(
  files.map(async (file) => {
    if (
      !approvedFixture.test(file) &&
      forbiddenPath.test(file) &&
      !/\.env\.(?:example|test\.example)$/.test(file)
    )
      forbiddenPaths.push(file);
    try {
      const content = await readFile(path.resolve(file), "utf8");
      if (!approvedFixture.test(file) && secretLiteral.test(content))
        secretPaths.push(file);
    } catch {
      /* path check still covers untracked files */
    }
  }),
);
if (forbiddenPaths.length || secretPaths.length) {
  console.error(
    JSON.stringify({
      error: "SECRET_HYGIENE_FAILED",
      forbiddenPaths: [...new Set(forbiddenPaths)],
      secretPaths: [...new Set(secretPaths)],
    }),
  );
  process.exit(1);
}
console.log(
  `secret hygiene verified: ${files.length} tracked/untracked files inspected; no high-confidence secrets or forbidden artifacts`,
);
