import { readFile } from "node:fs/promises";

const composePath = "docker/mail-own/compose.yml";
const productionComposePath = "docker/prod/compose.yml";
const workflowPath = ".github/workflows/test-web.yml";
const publishWorkflowPath = ".github/workflows/publish-dz23-image.yml";
const workflowPaths = [
  ".github/workflows/publish-dz23-image.yml",
  ".github/workflows/publish.yml",
  ".github/workflows/release-js-package.yml",
  ".github/workflows/release-python-package.yml",
  ".github/workflows/test-web.yml",
];
const spdxPath = "docs/dz23/runtime-components.spdx.json";
const staticRuntimeFiles = [
  "docker/Dockerfile",
  "apps/smtp-server/Dockerfile",
  "docker/mail-own/compose.yml",
  "docker/mail-own/compose.forwarding.yml",
  "docker/mail-own/compose.collector.yml",
  "docker/mail-own/compose.controlled-mx.yml",
  "docker/prod/compose.yml",
  "docker/prod/compose.mail-own.yml",
  "docker/mail-own/inbound.Dockerfile",
  "docker/mail-own/postfix/Dockerfile",
  "docker/Dockerfile.mcp",
  ".github/workflows/test-web.yml",
];
const requiredImages = new Map([
  [
    "rspamd/rspamd",
    "116c2e05bb03073f5ff3b41f407fb5f9ac13ae726e8f8d0cd56231e97d49d7b7",
  ],
  [
    "stalwartlabs/stalwart",
    "df7bab393cf4cf35c66358cec777d8329049b523ec0a3846f79741f9136b4518",
  ],
  [
    "valkey/valkey",
    "bed06242130285d540e3ab29a3a4128b72a05aeef0753d89320d5c1bd9a3998f",
  ],
  [
    "postgres",
    "ce81150802644ddfac1db4da9e63be6f2a3818aa6ee98a7a28838aeea65dc37a",
  ],
  [
    "rustfs/rustfs",
    "ed9210d6411d77ffceb70d94b964a3cb7d225983368bc25bebe01e995293dcc2",
  ],
  [
    "amazon/aws-cli",
    "526dd53df0618cd1c6fe56eb491164f542138597822e2361f5eb64c0dda41e63",
  ],
  [
    "usesend/usesend",
    "0828b2c36133cc89480f8272cfacdce436e4583b42936193ddaeef3938baf22a",
  ],
]);

function fail(message) {
  throw new Error(`SUPPLY_CHAIN_POLICY_FAIL:${message}`);
}

const compose = await readFile(composePath, "utf8");
const productionCompose = await readFile(productionComposePath, "utf8");
const workflow = await readFile(workflowPath, "utf8");
const publishWorkflow = await readFile(publishWorkflowPath, "utf8");
const workflowSources = await Promise.all(
  workflowPaths.map(async (path) => [path, await readFile(path, "utf8")]),
);
const spdx = JSON.parse(await readFile(spdxPath, "utf8"));
const staticRuntimeSources = await Promise.all(
  staticRuntimeFiles.map(async (path) => [path, await readFile(path, "utf8")]),
);

if (!workflow.includes("zricethezav/gitleaks:v8.24.2")) {
  fail("gitleaks must be pinned to v8.24.2");
}
if (workflow.includes("zricethezav/gitleaks:latest")) {
  fail("unpinned gitleaks image");
}
if (!workflow.includes("anchore/syft:v1.18.1")) {
  fail("CycloneDX SBOM generation is not pinned in CI");
}
if (!workflow.includes("aquasec/trivy:0.58.1")) {
  fail("Trivy scan is not pinned in CI");
}
if (!publishWorkflow.includes("zricethezav/gitleaks:v8.24.2")) {
  fail("owned image publish must scan for secrets before push");
}
if (!publishWorkflow.includes("anchore/syft:v1.18.1")) {
  fail("owned image publish must generate a pinned CycloneDX SBOM before push");
}
if (!publishWorkflow.includes("aquasec/trivy:0.58.1")) {
  fail("owned image publish must run a pinned Trivy scan before push");
}
if (!workflow.match(/docker\/setup-qemu-action@[0-9a-f]{40}/)) {
  fail("QEMU setup is not present in the continuous CI workflow");
}
if (
  !workflow.includes("docker buildx build") ||
  !workflow.includes("--platform linux/arm64")
) {
  fail("ARM64 smoke build is not present in the continuous CI workflow");
}
if (!publishWorkflow.includes("cosign sign --yes")) {
  fail("owned image publish must sign its digest with Cosign");
}
if (!publishWorkflow.match(/actions\/attest-build-provenance@[0-9a-f]{40}/)) {
  fail("owned image publish must attest provenance with a pinned action");
}

for (const [path, source] of workflowSources) {
  for (const line of source.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:-\s*)?uses:\s*([^@\s]+)@([^\s#]+)/);
    if (match && !/^[0-9a-f]{40}$/.test(match[2])) {
      fail(
        `${path} contains an unpinned GitHub Action: ${match[1]}@${match[2]}`,
      );
    }
  }
}

for (const [path, source] of staticRuntimeSources) {
  const stageAliases = new Set(
    [
      ...source.matchAll(
        /^\s*FROM\s+(?:--platform=\S+\s+)?\S+\s+AS\s+(\S+)/gim,
      ),
    ].map((match) => match[1]),
  );
  for (const line of source.split(/\r?\n/)) {
    const imageMatch = line.match(/^\s*image:\s*(\S+)/);
    const fromMatch = line.match(/^\s*FROM(?:\s+--platform=\S+)?\s+(\S+)/i);
    const reference = imageMatch?.[1] ?? fromMatch?.[1];
    if (!reference || reference.startsWith("${")) continue;
    if (stageAliases.has(reference)) continue;
    if (!reference.includes("@sha256:"))
      fail(`${path} contains an unpinned image reference: ${reference}`);
  }
}

const resourceProbe = await readFile(
  "docker/mail-own/probe-resource-budget.ps1",
  "utf8",
);
if (
  !resourceProbe.includes(
    "alpine:3.20@sha256:d9e853e87e55526f6b2917df91a2115c36dd7c696a35be12163d44e6e2a4b6bc",
  )
) {
  fail("resource budget helper image is not pinned");
}

if (
  !productionCompose.includes(
    "image: ${DZ23_MCP_IMAGE:?set DZ23_MCP_IMAGE to a digest-pinned MCP image}",
  )
) {
  fail(
    "production MCP image must be required and digest-pinned by deployment configuration",
  );
}

const packages = new Map((spdx.packages ?? []).map((pkg) => [pkg.name, pkg]));
for (const [image, digest] of requiredImages) {
  let imageLine = compose.match(
    new RegExp(`^\\s*image:\\s*${image.replace("/", "\\/")}:[^\\s]+`, "m"),
  )?.[0];
  if (!imageLine) {
    imageLine = productionCompose.match(
      new RegExp(`^\\s*image:\\s*${image.replace("/", "\\/")}:[^\\s]+`, "m"),
    )?.[0];
  }
  if (!imageLine?.includes(`@sha256:${digest}`)) {
    fail(`${image} is not pinned to the observed digest`);
  }

  const pkg = packages.get(image);
  const checksum = pkg?.checksums?.find(
    (entry) => entry.algorithm === "SHA256",
  )?.checksumValue;
  if (checksum !== digest) {
    fail(`${image} SPDX checksum does not match compose digest`);
  }
}

console.log(
  `supply-chain policy verified: ${requiredImages.size} SPDX runtime images and all static runtime references pinned, gitleaks/Syft/Trivy pinned`,
);
