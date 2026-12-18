import { gunzipSync } from "node:zlib";

export const MAX_TLS_RPT_REPORT_BYTES = 5 * 1024 * 1024;
export const MAX_TLS_RPT_ARCHIVE_BYTES = 25 * 1024 * 1024;

export type TlsRptPolicyResult = {
  policyType: string;
  policyString: string[];
  totalSuccessfulSessions: number;
  totalFailedSessions: number;
};

export type TlsRptReport = {
  organizationName: string;
  reportId: string;
  dateRange: { start: string; end: string };
  contactInfo?: string;
  policies: TlsRptPolicyResult[];
};

function requiredString(value: unknown, name: string): string {
  if (typeof value !== "string" || value.trim() === "")
    throw new Error(`TLS_RPT_INVALID_${name}`);
  return value.trim();
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function nonNegativeInteger(value: unknown, name: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0)
    throw new Error(`TLS_RPT_INVALID_${name}`);
  return value as number;
}

function validateDateRange(start: string, end: string) {
  const startMs = Date.parse(start);
  const endMs = Date.parse(end);
  if (
    !Number.isFinite(startMs) ||
    !Number.isFinite(endMs) ||
    endMs <= startMs ||
    endMs - startMs > 31 * 24 * 60 * 60 * 1000
  ) {
    throw new Error("TLS_RPT_INVALID_DATE_RANGE");
  }
}

export function parseTlsRptReport(
  input: string | Uint8Array,
  compressed = false,
): TlsRptReport {
  const bytes =
    typeof input === "string" ? Buffer.from(input, "utf8") : Buffer.from(input);
  if (
    bytes.length >
    (compressed ? MAX_TLS_RPT_ARCHIVE_BYTES : MAX_TLS_RPT_REPORT_BYTES)
  ) {
    throw new Error("TLS_RPT_REPORT_TOO_LARGE");
  }
  const reportBytes = compressed
    ? gunzipSync(bytes, { maxOutputLength: MAX_TLS_RPT_REPORT_BYTES + 1 })
    : bytes;
  if (reportBytes.length > MAX_TLS_RPT_REPORT_BYTES)
    throw new Error("TLS_RPT_EXPANSION_TOO_LARGE");
  let value: unknown;
  try {
    value = JSON.parse(reportBytes.toString("utf8"));
  } catch {
    throw new Error("TLS_RPT_INVALID_JSON");
  }
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("TLS_RPT_INVALID_DOCUMENT");
  const document = value as Record<string, unknown>;
  const dateRange = document["date-range"];
  if (!dateRange || typeof dateRange !== "object" || Array.isArray(dateRange))
    throw new Error("TLS_RPT_INVALID_DATE_RANGE");
  const range = dateRange as Record<string, unknown>;
  const policies = document.policies;
  if (!Array.isArray(policies) || policies.length === 0)
    throw new Error("TLS_RPT_NO_POLICIES");
  const start = requiredString(range["start-datetime"], "START_DATETIME");
  const end = requiredString(range["end-datetime"], "END_DATETIME");
  validateDateRange(start, end);
  return {
    organizationName: requiredString(
      document["organization-name"],
      "ORGANIZATION_NAME",
    ),
    reportId: requiredString(document["report-id"], "REPORT_ID"),
    dateRange: { start, end },
    contactInfo: optionalString(document["contact-info"]),
    policies: policies.map((entry) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry))
        throw new Error("TLS_RPT_INVALID_POLICY");
      const item = entry as Record<string, unknown>;
      const policy = item.policy;
      const summary = item.summary;
      if (
        !policy ||
        typeof policy !== "object" ||
        Array.isArray(policy) ||
        !summary ||
        typeof summary !== "object" ||
        Array.isArray(summary)
      ) {
        throw new Error("TLS_RPT_INVALID_POLICY");
      }
      const policyObject = policy as Record<string, unknown>;
      const summaryObject = summary as Record<string, unknown>;
      const policyString = policyObject["policy-string"];
      return {
        policyType: requiredString(policyObject["policy-type"], "POLICY_TYPE"),
        policyString: Array.isArray(policyString)
          ? policyString.map((item) => requiredString(item, "POLICY_STRING"))
          : [],
        totalSuccessfulSessions: nonNegativeInteger(
          summaryObject["total-successful-session-count"],
          "SUCCESS_COUNT",
        ),
        totalFailedSessions: nonNegativeInteger(
          summaryObject["total-failure-session-count"],
          "FAILURE_COUNT",
        ),
      };
    }),
  };
}
