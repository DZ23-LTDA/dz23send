import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = process.cwd();
const productionComposeFiles = [
  "docker/prod/compose.yml",
  "docker/prod/compose.mail-own.yml",
];
const secretName =
  /(?:PASSWORD|SECRET|TOKEN|ACCESS_KEY|PRIVATE_KEY|API_KEY|STRIPE_SECRET)/i;
const publicName = /(?:^|_)(?:PUBLIC|ID|PRICE_ID|PORT|URL|HOST|USER)$/i;

export function verifySecretBoundary({ envSource, composeSources }) {
  const failures = [];
  const clientStart = envSource.indexOf("  client: {");
  const runtimeStart = envSource.indexOf("  runtimeEnv: {", clientStart);
  if (clientStart < 0 || runtimeStart < 0 || runtimeStart <= clientStart) {
    failures.push("env.js:client schema boundary missing");
  } else {
    const clientBlock = envSource.slice(clientStart, runtimeStart);
    for (const match of clientBlock.matchAll(/^\s{4}([A-Z][A-Z0-9_]*)\s*:/gm)) {
      if (!match[1].startsWith("NEXT_PUBLIC_"))
        failures.push(`env.js:non-public client variable ${match[1]}`);
    }
  }

  for (const [file, source] of Object.entries(composeSources)) {
    for (const line of source.split(/\r?\n/)) {
      const match = line.match(
        /^\s*(?:-\s*)?([A-Z][A-Z0-9_]*)\s*[:=]\s*(.+?)\s*$/,
      );
      if (!match || !secretName.test(match[1]) || publicName.test(match[1]))
        continue;
      const value = match[2];
      if (!value.startsWith("${"))
        failures.push(`${file}:secret ${match[1]} is literal`);
      else if (!/:\?/.test(value))
        failures.push(`${file}:secret ${match[1]} is not required at deploy`);
    }
  }

  if (failures.length) throw new Error(failures.join("\n"));
  return {
    clientBoundary: true,
    composeFiles: Object.keys(composeSources).length,
  };
}

async function load() {
  const envSource = await readFile(
    path.join(root, "apps/web/src/env.js"),
    "utf8",
  );
  const composeSources = Object.fromEntries(
    await Promise.all(
      productionComposeFiles.map(async (file) => [
        file,
        await readFile(path.join(root, file), "utf8"),
      ]),
    ),
  );
  return { envSource, composeSources };
}

if (
  path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1])
) {
  try {
    const result = verifySecretBoundary(await load());
    console.log(
      `secret boundary verified: client schema is public-only across ${result.composeFiles} production compose files`,
    );
  } catch (error) {
    console.error(`SECRET_BOUNDARY_FAILED\n${error.message}`);
    process.exitCode = 1;
  }
}
