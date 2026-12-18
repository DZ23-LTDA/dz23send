import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const manifestPath = resolve(root, "docs/dz23/EVIDENCE-MANIFEST.json");
const schemaPath = resolve(root, "docs/dz23/EVIDENCE-MANIFEST.schema.json");
const trackedFiles = [
  "docs/dz23/EVIDENCE-MANIFEST.schema.json",
  "docs/dz23/CHECKPOINT.md",
  "docs/dz23/AUDIT-RETENTION.md",
  "docs/dz23/RESPONSIBLE-DISCLOSURE.md",
  "docs/dz23/INBOUND-SPOOL.md",
  "docs/dz23/TST-007-DEMO.md",
  "docs/dz23/FWD-E2E-2026-12-17.md",
  "docs/dz23/STALWART-E2E-2026-12-17.md",
  "docs/dz23/TST-004-AUTONOMY-2026-12-17.md",
  "docs/dz23/TST-008-COVERAGE-2026-12-17.md",
  "docs/dz23/BIL-007-STRIPE-CONTINGENCY-2026-12-17.md",
  "docs/dz23/C06-ATTEMPT-ISOLATION-2026-12-18.md",
  "docs/dz23/COM-001-BENCHMARK-2026-12-17.md",
  "docs/dz23/TST-007-GATE0-5-2026-12-17.md",
  "docs/dz23/TST-007-SESSION-2026-12-17.md",
  "docs/dz23/TST-007-RETRY-2026-12-17.md",
  "docs/dz23/PROD-MAIL-INTEGRATION.md",
  "docs/dz23/SOURCE-OFFER.md",
  "docs/dz23/SEO-UX-CRO-AUDIT-2026-12-18.md",
  "docs/dz23/WEBMAIL-PERFORMANCE-BUDGET.md",
  "docs/dz23/ADR-007-mcp-operational-control-plane.md",
  "docs/dz23/SRS.md",
  "docs/dz23/FWD-ROUTING.md",
  "docker/mail-own/compose.yml",
  "docker/mail-own/compose.collector.yml",
  "docker/mail-own/compose.controlled-mx.yml",
  "docker/mail-own/compose.forwarding.yml",
  "docker/mail-own/inbound.Dockerfile",
  "docker/mail-own/postfix/Dockerfile",
  "docker/mail-own/probe-resource-budget.ps1",
  "scripts/verify-egress-dependencies.mjs",
  "scripts/verify-mail-topology-contract.mjs",
  "scripts/verify-supply-chain-policy.mjs",
  "scripts/verify-topology-spike.mjs",
  ".github/workflows/test-web.yml",
  "docs/quality-loop/state.md",
  "apps/web/public/.well-known/security.txt",
].sort();

async function digest(relativePath) {
  const content = await readFile(resolve(root, relativePath), "utf8");
  const normalized = content.replace(/\r\n/g, "\n");
  return {
    path: relativePath,
    bytes: Buffer.byteLength(normalized, "utf8"),
    sha256: createHash("sha256").update(normalized, "utf8").digest("hex"),
  };
}

async function generate() {
  const manifest = {
    schemaVersion: 1,
    hashAlgorithm: "sha256",
    generatedBy: "scripts/evidence-manifest.mjs",
    files: await Promise.all(trackedFiles.map(digest)),
  };
  await writeFile(
    manifestPath,
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8",
  );
  console.log(`generated ${manifest.files.length} evidence entries`);
}

async function verify() {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const schema = JSON.parse(await readFile(schemaPath, "utf8"));
  if (
    schema.$schema !== "https://json-schema.org/draft/2020-12/schema" ||
    schema.properties?.schemaVersion?.const !== 1 ||
    schema.properties?.hashAlgorithm?.const !== "sha256"
  ) {
    throw new Error("INVALID_EVIDENCE_MANIFEST_SCHEMA");
  }
  if (
    manifest.schemaVersion !== 1 ||
    manifest.hashAlgorithm !== "sha256" ||
    manifest.generatedBy !== "scripts/evidence-manifest.mjs" ||
    !Array.isArray(manifest.files)
  ) {
    throw new Error("INVALID_EVIDENCE_MANIFEST");
  }
  const expected = new Map(trackedFiles.map((path) => [path, path]));
  if (manifest.files.length !== trackedFiles.length)
    throw new Error("EVIDENCE_MANIFEST_FILE_SET_MISMATCH");
  for (const entry of manifest.files) {
    if (
      !entry ||
      typeof entry.path !== "string" ||
      !Number.isInteger(entry.bytes) ||
      entry.bytes < 0 ||
      typeof entry.sha256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(entry.sha256) ||
      !expected.delete(entry.path)
    )
      throw new Error("EVIDENCE_MANIFEST_FILE_SET_MISMATCH");
    const actual = await digest(entry.path);
    if (actual.bytes !== entry.bytes || actual.sha256 !== entry.sha256) {
      throw new Error(`EVIDENCE_MANIFEST_MISMATCH:${entry.path}`);
    }
  }
  if (expected.size) throw new Error("EVIDENCE_MANIFEST_FILE_SET_MISMATCH");
  console.log(`verified ${manifest.files.length} evidence entries`);
}

const command = process.argv[2];
if (command === "generate") await generate();
else if (command === "verify") await verify();
else {
  console.error("usage: node scripts/evidence-manifest.mjs <generate|verify>");
  process.exitCode = 2;
}
