import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const root = resolve(fileURLToPath(new URL("../../..", import.meta.url)));
const expectedNode = (await readFile(resolve(root, ".nvmrc"), "utf8")).trim();
const expectedPnpm = JSON.parse(
  await readFile(resolve(root, "package.json"), "utf8"),
).packageManager?.replace(/^pnpm@/, "");
const fixtureTag = process.env.DZ23_FIXTURE_TAG ?? "tst001";
const expectedMessagesPerMailbox = Number.parseInt(
  process.env.DZ23_FIXTURE_MESSAGES ?? "10000",
  10,
);

function versionOf(value) {
  return value?.trim().replace(/^v/, "") ?? "";
}

const actualNode = versionOf(process.version);
const nodeVersionMatches = actualNode === versionOf(expectedNode);
const pnpmCommand = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
let actualPnpm = "";
try {
  actualPnpm = versionOf(
    execFileSync(pnpmCommand, ["--version"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }),
  );
} catch {
  throw new Error(`TST001_PNPM_UNAVAILABLE:${pnpmCommand}`);
}
const pnpmVersionMatches = actualPnpm === versionOf(expectedPnpm);
const db = new PrismaClient();

try {
  if (!nodeVersionMatches && process.env.DZ23_ALLOW_VERSION_DRIFT !== "1") {
    throw new Error(
      `TST001_VERSION_MISMATCH: expected Node ${expectedNode}, got ${process.version}; ` +
        "set DZ23_ALLOW_VERSION_DRIFT=1 only for diagnostic runs",
    );
  }
  if (!pnpmVersionMatches && process.env.DZ23_ALLOW_VERSION_DRIFT !== "1") {
    throw new Error(
      `TST001_PNPM_VERSION_MISMATCH: expected pnpm ${expectedPnpm}, got ${actualPnpm}; ` +
        "set DZ23_ALLOW_VERSION_DRIFT=1 only for diagnostic runs",
    );
  }

  if (
    !Number.isInteger(expectedMessagesPerMailbox) ||
    expectedMessagesPerMailbox < 1 ||
    expectedMessagesPerMailbox > 10000
  ) {
    throw new Error(
      "DZ23_FIXTURE_MESSAGES must be an integer between 1 and 10000",
    );
  }

  const teams = await db.team.findMany({
    where: { name: { startsWith: `DZ23 TST-001 ${fixtureTag}-` } },
    select: { id: true, name: true, mailboxes: { select: { id: true } } },
    orderBy: { id: "asc" },
  });
  const mailboxIds = teams.flatMap((team) =>
    team.mailboxes.map(({ id }) => id),
  );
  const counts = await Promise.all(
    mailboxIds.map(async (mailboxId) =>
      db.mailboxMessage.count({ where: { mailboxId } }),
    ),
  );
  const totalMessages = counts.reduce((sum, count) => sum + count, 0);
  const checks = {
    nodeVersion: {
      expected: expectedNode,
      actual: process.version,
      matches: nodeVersionMatches,
    },
    pnpmVersion: {
      expected: expectedPnpm,
      actual: actualPnpm,
      matches: pnpmVersionMatches,
    },
    tenantCount: teams.length,
    mailboxCount: mailboxIds.length,
    messagesPerMailbox: counts,
    totalMessages,
    syntheticOnly: teams.every((team) => team.name.startsWith("DZ23 TST-001 ")),
    packageManager: expectedPnpm ? `pnpm@${expectedPnpm}` : "not-declared",
  };

  if (teams.length !== 2)
    throw new Error(`TST001_TENANT_COUNT:${teams.length}`);
  if (mailboxIds.length !== 2)
    throw new Error(`TST001_MAILBOX_COUNT:${mailboxIds.length}`);
  if (counts.some((count) => count !== expectedMessagesPerMailbox)) {
    throw new Error(`TST001_MESSAGE_COUNTS:${counts.join(",")}`);
  }

  console.log(JSON.stringify({ fixture: "TST-001", ...checks }));
} finally {
  await db.$disconnect();
}
