import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const sidebarPath = resolve(root, "apps/web/src/components/AppSideBar.tsx");
const sidebar = await readFile(sidebarPath, "utf8");
const guardedLayouts = [
  "apps/web/src/app/(dashboard)/contacts/layout.tsx",
  "apps/web/src/app/(dashboard)/campaigns/layout.tsx",
];

for (const [label, path] of [
  ["Contacts", "/contacts"],
  ["Campaigns", "/campaigns"],
]) {
  if (
    sidebar.includes(`title: "${label}"`) ||
    sidebar.includes(`href=\"${path}\"`)
  ) {
    throw new Error(`LAUNCH_SCOPE_DEFAULT_LINK:${label}:${path}`);
  }
}

if (sidebar.includes("<span>Marketing</span>")) {
  throw new Error("LAUNCH_SCOPE_DEFAULT_GROUP:Marketing");
}

for (const relativePath of guardedLayouts) {
  const layout = await readFile(resolve(root, relativePath), "utf8");
  if (
    !layout.includes("DZ23_ENABLE_MARKETING") ||
    !layout.includes("notFound")
  ) {
    throw new Error(`LAUNCH_SCOPE_UNGUARDED_ROUTE:${relativePath}`);
  }
}

console.log(
  "launch scope verified: marketing/contact navigation is not linked by default",
);
