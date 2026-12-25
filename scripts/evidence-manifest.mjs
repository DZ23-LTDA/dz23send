import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";

const execFileAsync = promisify(execFile);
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
  "docs/dz23/FWD-004-EVIDENCE-2026-12-21.md",
  "docs/dz23/FWD-004-INDEPENDENT-REVIEW-2026-12-21.md",
  "docs/dz23/STALWART-E2E-2026-12-17.md",
  "docs/dz23/TST-004-AUTONOMY-2026-12-17.md",
  "docs/dz23/TST-008-COVERAGE-2026-12-17.md",
  "docs/dz23/TST-001-RECHECK-2026-12-20.md",
  "docs/dz23/TST-007-SESSION-2026-12-20.md",
  "docs/dz23/BIL-007-STRIPE-CONTINGENCY-2026-12-17.md",
  "docs/dz23/BOX-SEARCH-EVIDENCE-2026-12-23.md",
  "docs/dz23/TST-006-INDEPENDENT-REVIEW-2026-12-23.md",
  "docs/dz23/C06-ATTEMPT-ISOLATION-2026-12-18.md",
  "docs/dz23/C06-POSTFIX-RECONCILIATION-2026-12-20.md",
  "docs/dz23/COM-001-BENCHMARK-2026-12-17.md",
  "docs/dz23/TST-007-GATE0-5-2026-12-17.md",
  "docs/dz23/TST-007-SESSION-2026-12-17.md",
  "docs/dz23/TST-007-RETRY-2026-12-17.md",
  "docs/dz23/PROD-MAIL-INTEGRATION.md",
  "docs/dz23/SOURCE-OFFER.md",
  "docs/dz23/SEO-UX-CRO-AUDIT-2026-12-18.md",
  "docs/dz23/WEBMAIL-PERFORMANCE-BUDGET.md",
  "docs/dz23/ADR-007-mcp-operational-control-plane.md",
  "docs/dz23/ONBOARDING-DZ23SEND.md",
  "docs/dz23/OPS-OBSERVABILITY.md",
  "docs/dz23/RUNBOOK-OPERACAO-DZ23SEND.md",
  "docs/dz23/CHANGELOG-DZ23SEND.md",
  "docs/dz23/COM-004-EVIDENCE.md",
  "docs/dz23/SEND-003-DNS-EVIDENCE-2026-12-25.md",
  "docs/dz23/C13-SENDER-DOMAIN-AUTH-EVIDENCE-2026-12-25.md",
  "docs/dz23/SECURITY-13-AUDIT-2026-12-25.md",
  "docs/dz23/SRS.md",
  "docs/dz23/FWD-ROUTING.md",
  "docker/mail-own/compose.yml",
  "docker/mail-own/compose.collector.yml",
  "docker/mail-own/compose.controlled-mx.yml",
  "docker/mail-own/compose.forwarding.yml",
  "docker/mail-own/inbound.Dockerfile",
  "docker/mail-own/postfix/Dockerfile",
  "docker/mail-own/probe-resource-budget.ps1",
  "scripts/evidence-manifest.test.mjs",
  "scripts/verify-egress-dependencies.mjs",
  "scripts/verify-prod-observability.mjs",
  "scripts/verify-launch-scope.mjs",
  "scripts/verify-launch-docs.mjs",
  "scripts/verify-mcp-boundary.mjs",
  "scripts/verify-mail-topology-contract.mjs",
  "scripts/verify-supply-chain-policy.mjs",
  "scripts/verify-topology-spike.mjs",
  ".github/workflows/test-web.yml",
  "docs/quality-loop/state.md",
  "apps/web/public/.well-known/security.txt",
  "apps/web/src/app/status/page.tsx",
].sort();

const allowedRecordKeys = new Set([
  "req_id",
  "gate",
  "test_cmd",
  "env",
  "started_at",
  "finished_at",
  "status",
  "evidence",
  "limitations",
  "reviewer",
  "external_authorization",
]);
const allowedEnvKeys = new Set(["host", "arch", "commit", "versions"]);
const allowedReviewerKeys = new Set([
  "name",
  "provider",
  "is_author",
  "review_artifact_id",
]);
const allowedAuthorizationKeys = new Set(["required", "ref"]);
const allowedEvidenceKeys = new Set([
  "id",
  "type",
  "path",
  "sha256",
  "sanitized",
]);

function assertExactKeys(value, allowed, label) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(`INVALID_EVIDENCE_MANIFEST:${label}`);
  const keys = Object.keys(value);
  if (keys.length !== allowed.size || keys.some((key) => !allowed.has(key)))
    throw new Error(`INVALID_EVIDENCE_MANIFEST:${label}_FIELDS`);
}

function isDateTimeOrNull(value) {
  return (
    value === null ||
    (typeof value === "string" &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value) &&
      Number.isFinite(Date.parse(value)))
  );
}

function assertManifestShape(manifest, schema) {
  if (
    schema.$schema !== "https://json-schema.org/draft/2020-12/schema" ||
    schema.type !== "array" ||
    schema.items?.type !== "object"
  )
    throw new Error("INVALID_EVIDENCE_MANIFEST_SCHEMA");
  if (!Array.isArray(manifest) || manifest.length === 0)
    throw new Error("INVALID_EVIDENCE_MANIFEST");

  const recordKeys = new Set();
  const evidenceIds = new Set();
  for (const record of manifest) {
    assertExactKeys(record, allowedRecordKeys, "RECORD");
    if (
      typeof record.req_id !== "string" ||
      !/^[A-Z]+-[0-9]{3}$/.test(record.req_id) ||
      !["F0", "F1", "F2", "F3", "F4"].includes(record.gate) ||
      typeof record.test_cmd !== "string" ||
      ![
        "PASS",
        "FAIL",
        "PARTIAL",
        "NOT_TESTED",
        "BLOCKED_BY_EXTERNAL_DEPENDENCY",
      ].includes(record.status) ||
      typeof record.limitations !== "string"
    )
      throw new Error("INVALID_EVIDENCE_MANIFEST:RECORD_VALUES");
    assertExactKeys(record.env, allowedEnvKeys, "ENV");
    if (
      typeof record.env.host !== "string" ||
      typeof record.env.arch !== "string" ||
      !/^[0-9a-f]{40}$/.test(record.env.commit) ||
      !record.env.versions ||
      typeof record.env.versions !== "object" ||
      Array.isArray(record.env.versions)
    )
      throw new Error("INVALID_EVIDENCE_MANIFEST:ENV_VALUES");
    const recordKey = `${record.req_id}|${record.gate}|${record.env.commit}`;
    if (recordKeys.has(recordKey))
      throw new Error(`EVIDENCE_MANIFEST_DUPLICATE_RECORD:${recordKey}`);
    recordKeys.add(recordKey);
    if (
      !isDateTimeOrNull(record.started_at) ||
      !isDateTimeOrNull(record.finished_at)
    )
      throw new Error("INVALID_EVIDENCE_MANIFEST:TIMESTAMP");
    if (!Array.isArray(record.evidence))
      throw new Error("INVALID_EVIDENCE_MANIFEST:EVIDENCE");
    for (const evidence of record.evidence) {
      assertExactKeys(evidence, allowedEvidenceKeys, "EVIDENCE");
      if (
        typeof evidence.id !== "string" ||
        !/^EVID-[A-Za-z0-9-]+$/.test(evidence.id) ||
        typeof evidence.type !== "string" ||
        typeof evidence.path !== "string" ||
        !trackedFiles.includes(evidence.path) ||
        typeof evidence.sha256 !== "string" ||
        !/^[a-f0-9]{64}$/.test(evidence.sha256) ||
        evidence.sanitized !== true
      )
        throw new Error("INVALID_EVIDENCE_MANIFEST:EVIDENCE_VALUES");
      if (evidenceIds.has(evidence.id))
        throw new Error(`EVIDENCE_MANIFEST_DUPLICATE_ID:${evidence.id}`);
      evidenceIds.add(evidence.id);
    }
    assertExactKeys(record.reviewer, allowedReviewerKeys, "REVIEWER");
    if (
      typeof record.reviewer.name !== "string" ||
      typeof record.reviewer.provider !== "string" ||
      typeof record.reviewer.is_author !== "boolean" ||
      (record.reviewer.review_artifact_id !== null &&
        typeof record.reviewer.review_artifact_id !== "string")
    )
      throw new Error("INVALID_EVIDENCE_MANIFEST:REVIEWER_VALUES");
    const reviewArtifact = record.evidence.find(
      (evidence) => evidence.id === record.reviewer.review_artifact_id,
    );
    if (
      record.reviewer.is_author === false &&
      (!record.reviewer.review_artifact_id ||
        !reviewArtifact ||
        reviewArtifact.type !== "independent-review")
    )
      throw new Error(
        "INVALID_EVIDENCE_MANIFEST:REVIEWER_REQUIRES_INDEPENDENT_ARTIFACT",
      );
    if (
      record.reviewer.is_author === true &&
      record.reviewer.review_artifact_id
    )
      throw new Error(
        "INVALID_EVIDENCE_MANIFEST:AUTHOR_CANNOT_HAVE_INDEPENDENT_ARTIFACT",
      );
    if (record.status === "PASS" && record.reviewer.is_author !== false)
      throw new Error(
        "INVALID_EVIDENCE_MANIFEST:PASS_REQUIRES_INDEPENDENT_REVIEW",
      );
    assertExactKeys(
      record.external_authorization,
      allowedAuthorizationKeys,
      "AUTHORIZATION",
    );
    if (
      typeof record.external_authorization.required !== "boolean" ||
      typeof record.external_authorization.ref !== "string"
    )
      throw new Error("INVALID_EVIDENCE_MANIFEST:AUTHORIZATION_VALUES");
  }
}

async function digest(relativePath) {
  const content = await readFile(resolve(root, relativePath), "utf8");
  const normalized = content.replace(/\r\n/g, "\n");
  return {
    path: relativePath,
    sha256: createHash("sha256").update(normalized, "utf8").digest("hex"),
  };
}

async function currentCommit() {
  const { stdout } = await execFileAsync("git", ["rev-parse", "HEAD"], {
    cwd: root,
  });
  const commit = stdout.trim();
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error("INVALID_GIT_COMMIT");
  return commit;
}

async function currentParentCommit() {
  try {
    // `git rev-parse HEAD^` fails in a depth-1 CI checkout even though the
    // parent hash is present in the HEAD commit metadata. Read that metadata
    // directly so generated manifests remain verifiable in shallow clones.
    const { stdout } = await execFileAsync(
      "git",
      ["show", "-s", "--format=%P", "HEAD"],
      {
        cwd: root,
      },
    );
    const parent = stdout.trim().split(/\s+/)[0] ?? "";
    return /^[0-9a-f]{40}$/.test(parent) ? parent : null;
  } catch {
    return null;
  }
}

function assertManifestCommitFreshness(record, headCommit, parentCommit) {
  if (record.env.commit !== headCommit && record.env.commit !== parentCommit) {
    throw new Error(
      `EVIDENCE_MANIFEST_STALE_COMMIT:${record.env.commit}:expected:${headCommit}${parentCommit ? `|${parentCommit}` : ""}`,
    );
  }
}

async function currentVersions() {
  const packageJson = JSON.parse(
    await readFile(resolve(root, "package.json"), "utf8"),
  );
  const packageManager = packageJson.packageManager;
  return {
    node: process.version,
    packageManager:
      typeof packageManager === "string" ? packageManager : "not-declared",
  };
}

async function generate() {
  const timestamp = new Date().toISOString();
  let previousRecord = null;
  try {
    const previous = JSON.parse(await readFile(manifestPath, "utf8"));
    previousRecord =
      previous.find((record) => record.req_id === "TST-006") ?? null;
  } catch {
    // First generation has no previous review to preserve.
  }
  const preserveIndependentReview = Boolean(
    previousRecord?.status === "PASS" &&
    previousRecord.reviewer?.is_author === false &&
    previousRecord.reviewer?.review_artifact_id,
  );
  const previousEvidenceTypes = new Map(
    (previousRecord?.evidence ?? []).map((evidence) => [
      evidence.path,
      evidence.type,
    ]),
  );
  const [commit, versions, files] = await Promise.all([
    currentCommit(),
    currentVersions(),
    Promise.all(trackedFiles.map(digest)),
  ]);
  const record = {
    req_id: "TST-006",
    gate: "F1",
    test_cmd: "node scripts/evidence-manifest.mjs verify",
    env: { host: "local", arch: process.arch, commit, versions },
    started_at: timestamp,
    finished_at: timestamp,
    status: preserveIndependentReview ? "PASS" : "PARTIAL",
    evidence: files.map((file) => ({
      id: `EVID-TST006-${createHash("sha256").update(file.path).digest("hex").slice(0, 12)}`,
      type: previousEvidenceTypes.get(file.path) ?? "sanitized-artifact",
      path: file.path,
      sha256: file.sha256,
      sanitized: true,
    })),
    limitations: preserveIndependentReview
      ? previousRecord.limitations
      : "Manifesto local de integridade dos artefatos selecionados. Não há revisor independente nesta execução e o registro não substitui homologação externa.",
    reviewer: preserveIndependentReview
      ? previousRecord.reviewer
      : {
          name: "Codex",
          provider: "OpenAI",
          is_author: true,
          review_artifact_id: null,
        },
    external_authorization: { required: false, ref: "not-required" },
  };
  await writeFile(
    manifestPath,
    `${JSON.stringify([record], null, 2)}\n`,
    "utf8",
  );
  console.log(
    `generated ${record.evidence.length} evidence artifacts in 1 record`,
  );
}

async function verify() {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const schema = JSON.parse(await readFile(schemaPath, "utf8"));
  assertManifestShape(manifest, schema);
  const [headCommit, parentCommit] = await Promise.all([
    currentCommit(),
    currentParentCommit(),
  ]);
  for (const record of manifest) {
    assertManifestCommitFreshness(record, headCommit, parentCommit);
  }
  const seen = new Set();
  for (const record of manifest) {
    for (const entry of record.evidence) {
      if (seen.has(entry.path))
        throw new Error(`EVIDENCE_MANIFEST_DUPLICATE:${entry.path}`);
      seen.add(entry.path);
      const actual = await digest(entry.path);
      if (actual.sha256 !== entry.sha256)
        throw new Error(`EVIDENCE_MANIFEST_MISMATCH:${entry.path}`);
    }
  }
  if (
    seen.size !== trackedFiles.length ||
    trackedFiles.some((path) => !seen.has(path))
  )
    throw new Error("EVIDENCE_MANIFEST_FILE_SET_MISMATCH");
  console.log(
    `verified ${manifest.length} manifest records and ${seen.size} evidence artifacts`,
  );
}

export { assertManifestCommitFreshness, assertManifestShape, trackedFiles };

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const command = process.argv[2];
  if (command === "generate") await generate();
  else if (command === "verify") await verify();
  else {
    console.error(
      "usage: node scripts/evidence-manifest.mjs <generate|verify>",
    );
    process.exitCode = 2;
  }
}
