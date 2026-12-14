import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const securityTxt = await readFile(
  resolve(root, "apps/web/public/.well-known/security.txt"),
  "utf8",
);
const required = ["Contact:", "Policy:", "Preferred-Languages:", "Expires:"];
for (const field of required) {
  if (!securityTxt.split(/\r?\n/).some((line) => line.startsWith(field))) {
    throw new Error(`SECURITY_TXT_MISSING:${field}`);
  }
}
if (
  !securityTxt.includes("github.com/DZ23-LTDA/dz23send/security/advisories/new")
) {
  throw new Error("SECURITY_TXT_CONTACT_NOT_PRIVATE_ADVISORY");
}
if (!securityTxt.includes("RESPONSIBLE-DISCLOSURE.md")) {
  throw new Error("SECURITY_TXT_POLICY_NOT_PROJECT_POLICY");
}
console.log("security.txt verified");
