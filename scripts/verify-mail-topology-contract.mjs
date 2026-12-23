import { spawnSync } from "node:child_process";

const files = [
  "docker/prod/compose.yml",
  "docker/mail-own/compose.yml",
  "docker/prod/compose.mail-own.yml",
];

const environment = {
  ...process.env,
  POSTGRES_USER: "ci",
  POSTGRES_PASSWORD: "ci",
  POSTGRES_DB: "ci",
  DATABASE_URL: "postgresql://ci:ci@postgres:5432/ci",
  NEXTAUTH_URL: "http://localhost:3000",
  NEXTAUTH_SECRET: "ci-secret",
  AWS_DEFAULT_REGION: "us-east-1",
  DZ23_DKIM_MASTER_KEY: "ci-dkim-master-key",
  FROM_EMAIL: "noreply@example.test",
  GITHUB_ID: "ci",
  GITHUB_SECRET: "ci",
  REDIS_URL: "redis://redis:6379",
  SMTP_HOST: "postfix",
  DZ23_USESEND_IMAGE:
    "ghcr.io/dz23/usesend@sha256:0000000000000000000000000000000000000000000000000000000000000000",
  RUSTFS_ACCESS_KEY: "ci",
  RUSTFS_SECRET_KEY: "ci-secret",
  MINIO_ROOT_USER: "ci",
  MINIO_ROOT_PASSWORD: "ci-secret",
  S3_COMPATIBLE_BUCKET: "ci",
  // The production compose requires this value. The topology verifier only
  // materializes configuration and must remain runnable without a local .env.
  // This synthetic process-only value is not persisted to the repository or
  // treated as a usable production credential.
  DZ23_MCP_INTERNAL_SECRET: "ci-mcp-internal-secret-012345678901234567890",
  DZ23_MCP_IMAGE:
    "ghcr.io/dz23/dz23-mcp@sha256:0000000000000000000000000000000000000000000000000000000000000000",
  DZ23_SMTP_IMAGE:
    "ghcr.io/dz23/dz23-smtp@sha256:0000000000000000000000000000000000000000000000000000000000000000",
  DZ23_SMTP_AUTH_TOKEN: "ci-smtp-control-plane-secret-012345678901234567890",
  DZ23_SMTP_TLS_KEY_FILE: "/tmp/dz23-smtp-server.key",
  DZ23_SMTP_TLS_CERT_FILE: "/tmp/dz23-smtp-server.crt",
};

const result = spawnSync(
  "docker",
  [
    "compose",
    ...files.flatMap((file) => ["-f", file]),
    "config",
    "--format",
    "json",
  ],
  {
    cwd: new URL("..", import.meta.url),
    env: environment,
    encoding: "utf8",
  },
);

if (result.status !== 0) {
  console.error(result.stderr || result.stdout);
  process.exit(result.status ?? 1);
}

const config = JSON.parse(result.stdout);
const services = config.services ?? {};
const networks = config.networks ?? {};
const networkNames = (service) =>
  Object.keys(services[service]?.networks ?? {});
const environmentEntries = (service) => {
  const environment = services[service]?.environment ?? {};
  if (Array.isArray(environment)) return environment;
  return Object.entries(environment).map(
    ([key, value]) => `${key}=${value ?? ""}`,
  );
};
const usesendEnvironment = environmentEntries("usesend");
const violations = [];

if (
  !networkNames("usesend").includes("mail") ||
  networkNames("usesend").includes("mta-egress")
) {
  violations.push("usesend must use internal mail and must not use mta-egress");
}
if (
  !networkNames("postfix").includes("mail") ||
  !networkNames("postfix").includes("mta-egress")
) {
  violations.push("postfix must use mail and mta-egress");
}
for (const service of ["inbound", "rspamd", "stalwart"]) {
  if (
    !networkNames(service).includes("mail") ||
    networkNames(service).includes("mta-egress")
  ) {
    violations.push(`${service} must use mail and must not use mta-egress`);
  }
}
if (networks.mail?.internal !== true)
  violations.push("mail network must be internal");
if (networks["mta-egress"]?.internal === true)
  violations.push("mta-egress must remain externally routable for MX delivery");
if (services.usesend?.pull_policy !== "never")
  violations.push("usesend must use pull_policy=never");
if (!String(services.usesend?.image ?? "").includes("@sha256:"))
  violations.push("usesend image must be digest-pinned");
if (!usesendEnvironment.includes("DZ23_MAIL_TRANSPORT=smtp"))
  violations.push("usesend must force the owned SMTP transport");
const forbiddenLegacyMailConfig = [
  "AWS_ACCESS_KEY",
  "AWS_SECRET_KEY",
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_SES_ENDPOINT",
  "AWS_SNS_ENDPOINT",
  "SNS_SIGNATURE_VERIFICATION",
];
for (const key of forbiddenLegacyMailConfig) {
  if (usesendEnvironment.some((entry) => entry.startsWith(`${key}=`)))
    violations.push(
      `usesend must not inject legacy AWS/SES/SNS setting ${key}`,
    );
}
if (!networkNames("smtp-submission").includes("mail"))
  violations.push("smtp-submission must use the internal mail network");
if (networkNames("smtp-submission").includes("mta-egress"))
  violations.push("smtp-submission must not use mta-egress");
if (!String(services["smtp-submission"]?.image ?? "").includes("@sha256:"))
  violations.push("smtp-submission image must be digest-pinned");
if (services["smtp-submission"]?.environment?.DZ23_SMTP_REQUIRE_TLS !== "true")
  violations.push("smtp-submission must require TLS");
const smtpSubmissionPorts = services["smtp-submission"]?.ports ?? [];
const exposesTargetPort = (target) =>
  smtpSubmissionPorts.some((port) =>
    typeof port === "object"
      ? Number(port.target) === target
      : String(port).split(":").at(-1)?.split("/")[0] === String(target),
  );
if (!exposesTargetPort(587))
  violations.push("smtp-submission must publish target port 587");
if (!exposesTargetPort(465))
  violations.push("smtp-submission must publish target port 465");
if (!services["smtp-submission"]?.environment?.DZ23_SMTP_AUTH_TOKEN)
  violations.push("smtp-submission must require the control-plane auth token");

if (violations.length > 0) {
  console.error(JSON.stringify({ violations }, null, 2));
  process.exit(1);
}

console.log(
  JSON.stringify({
    usesendNetworks: networkNames("usesend"),
    postfixNetworks: networkNames("postfix"),
    mailInternal: networks.mail.internal,
    mtaEgressConsumers: Object.entries(services)
      .filter(([name]) => networkNames(name).includes("mta-egress"))
      .map(([name]) => name),
    violations: 0,
  }),
);
