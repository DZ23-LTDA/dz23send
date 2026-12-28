import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = process.cwd();
const composeFiles = ["docker/prod/compose.yml", "docker/mail-own/compose.yml"];
const runtimeDockerfiles = [
  "docker/Dockerfile",
  "docker/Dockerfile.mcp",
  "docker/mail-own/inbound.Dockerfile",
];

function serviceBlocks(source) {
  const lines = source.split(/\r?\n/);
  const servicesIndex = lines.findIndex((line) => line === "services:");
  if (servicesIndex < 0) throw new Error("CONTAINER_HARDENING_NO_SERVICES");
  const blocks = [];
  let current = null;
  for (const line of lines.slice(servicesIndex + 1)) {
    if (/^[^\s]/.test(line) && line.trim() !== "") break;
    const match = line.match(/^  ([a-zA-Z0-9_.-]+):\s*$/);
    if (match) {
      if (current) blocks.push(current);
      current = { name: match[1], text: "" };
    } else if (current) {
      current.text += `${line}\n`;
    }
  }
  if (current) blocks.push(current);
  return blocks;
}

function assertComposeHardening(file, source) {
  const failures = [];
  for (const service of serviceBlocks(source)) {
    if (!/no-new-privileges:true/.test(service.text))
      failures.push(`${file}:${service.name}:missing no-new-privileges`);
    if (/^\s+privileged:\s*true\s*$/m.test(service.text))
      failures.push(`${file}:${service.name}:privileged=true`);
    if (/^\s+network_mode:\s*host\s*$/m.test(service.text))
      failures.push(`${file}:${service.name}:host network`);
    if (/^\s+image:\s+[^\n]*:latest\s*$/m.test(service.text))
      failures.push(`${file}:${service.name}:floating latest image`);
    if (/^\s+image:\s+[^\n]*\$\{[^}:]+\}\s*$/m.test(service.text))
      failures.push(`${file}:${service.name}:unconstrained image variable`);
    if (!/cap_drop:\s*\n\s+- ALL\b/.test(service.text))
      failures.push(`${file}:${service.name}:missing cap_drop ALL`);
  }
  return failures;
}

export function verifyContainerHardening({
  composeSources,
  dockerfileSources,
}) {
  const failures = [];
  for (const [file, source] of Object.entries(composeSources))
    failures.push(...assertComposeHardening(file, source));
  for (const [file, source] of Object.entries(dockerfileSources)) {
    const users = [...source.matchAll(/^USER\s+([^\s#]+)/gm)].map(
      (match) => match[1],
    );
    if (!users.some((user) => !/^0(?::0)?$/.test(user)))
      failures.push(`${file}:runtime image has no explicit non-root USER`);
  }
  if (failures.length) throw new Error(failures.join("\n"));
  return {
    composeFiles: Object.keys(composeSources).length,
    dockerfiles: Object.keys(dockerfileSources).length,
  };
}

async function load() {
  const composeSources = Object.fromEntries(
    await Promise.all(
      composeFiles.map(async (file) => [
        file,
        await readFile(path.join(root, file), "utf8"),
      ]),
    ),
  );
  const dockerfileSources = Object.fromEntries(
    await Promise.all(
      runtimeDockerfiles.map(async (file) => [
        file,
        await readFile(path.join(root, file), "utf8"),
      ]),
    ),
  );
  return { composeSources, dockerfileSources };
}

if (
  path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1])
) {
  try {
    const result = verifyContainerHardening(await load());
    console.log(
      `container hardening verified: ${result.composeFiles} compose files and ${result.dockerfiles} runtime Dockerfiles`,
    );
  } catch (error) {
    console.error(`CONTAINER_HARDENING_FAILED\n${error.message}`);
    process.exitCode = 1;
  }
}
