import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const sidebarPath = resolve(root, "apps/web/src/components/AppSideBar.tsx");
const sidebar = await readFile(sidebarPath, "utf8");

for (const [label, path] of [
  ["Contacts", "/contacts"],
  ["Campaigns", "/campaigns"],
]) {
  if (sidebar.includes(`title: "${label}"`) || sidebar.includes(`href=\"${path}\"`)) {
    throw new Error(`LAUNCH_SCOPE_DEFAULT_LINK:${label}:${path}`);
  }
}

if (sidebar.includes("<span>Marketing</span>")) {
  throw new Error("LAUNCH_SCOPE_DEFAULT_GROUP:Marketing");
}

console.log(
  "launch scope verified: marketing/contact navigation is not linked by default",
);
