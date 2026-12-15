import { readFile } from "node:fs/promises";

const composePath = "docker/mail-own/compose.yml";
const productionComposePath = "docker/prod/compose.yml";
const workflowPath = ".github/workflows/test-web.yml";
const spdxPath = "docs/dz23/runtime-components.spdx.json";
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
  ["postgres", "ce81150802644ddfac1db4da9e63be6f2a3818aa6ee98a7a28838aeea65dc37a"],
  ["rustfs/rustfs", "ed9210d6411d77ffceb70d94b964a3cb7d225983368bc25bebe01e995293dcc2"],
  ["amazon/aws-cli", "526dd53df0618cd1c6fe56eb491164f542138597822e2361f5eb64c0dda41e63"],
  ["usesend/usesend", "0828b2c36133cc89480f8272cfacdce436e4583b42936193ddaeef3938baf22a"],
]);

function fail(message) {
  throw new Error(`SUPPLY_CHAIN_POLICY_FAIL:${message}`);
}

const compose = await readFile(composePath, "utf8");
const productionCompose = await readFile(productionComposePath, "utf8");
const workflow = await readFile(workflowPath, "utf8");
const spdx = JSON.parse(await readFile(spdxPath, "utf8"));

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
if (!workflow.includes("docker/setup-qemu-action@v3")) {
  fail("QEMU setup is not present in the continuous CI workflow");
}
if (
  !workflow.includes("docker buildx build") ||
  !workflow.includes("--platform linux/arm64")
) {
  fail("ARM64 smoke build is not present in the continuous CI workflow");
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
  `supply-chain policy verified: ${requiredImages.size} runtime images pinned, gitleaks/Syft/Trivy pinned`,
);
