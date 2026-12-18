import { gunzipSync } from "node:zlib";
import { isIP } from "node:net";

export const MAX_DMARC_REPORT_BYTES = 5 * 1024 * 1024;
export const MAX_DMARC_ARCHIVE_BYTES = 25 * 1024 * 1024;

export type DmarcReportRecord = {
  sourceIp: string;
  count: number;
  disposition: string;
  policyDisposition?: string;
  dkimAlignment?: string;
  spfAlignment?: string;
  dkim: string;
  spf: string;
  headerFrom: string;
};

export type DmarcAggregateReport = {
  orgName: string;
  reportId: string;
  dateRange: { begin: number; end: number };
  policy: {
    domain: string;
    adkim?: string;
    aspf?: string;
    p?: string;
    pct?: number;
  };
  records: DmarcReportRecord[];
};

function text(xml: string, tag: string, required = true): string | undefined {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matches = [
    ...xml.matchAll(
      new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)</${escaped}>`, "gi"),
    ),
  ];
  if (matches.length > 1)
    throw new Error(`DMARC_REPORT_DUPLICATE_${tag.toUpperCase()}`);
  if (matches.length === 0) {
    if (required) throw new Error(`DMARC_REPORT_MISSING_${tag.toUpperCase()}`);
    return undefined;
  }
  const value = matches[0]?.[1];
  if (value === undefined) {
    if (required) throw new Error(`DMARC_REPORT_MISSING_${tag.toUpperCase()}`);
    return undefined;
  }
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

function requiredText(xml: string, tag: string): string {
  const value = text(xml, tag);
  if (value === undefined)
    throw new Error(`DMARC_REPORT_MISSING_${tag.toUpperCase()}`);
  return value;
}

function requiredNumber(xml: string, tag: string): number {
  const value = requiredText(xml, tag);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0)
    throw new Error(`DMARC_REPORT_INVALID_${tag.toUpperCase()}`);
  return parsed;
}

function optionalNumber(xml: string, tag: string): number | undefined {
  const value = text(xml, tag, false);
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0)
    throw new Error(`DMARC_REPORT_INVALID_${tag.toUpperCase()}`);
  return parsed;
}

function blocks(xml: string, tag: string): string[] {
  return [
    ...xml.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "gi")),
  ].flatMap((match) => (match[1] ? [match[1]] : []));
}

function validateDateRange(begin: number, end: number) {
  if (end <= begin || end - begin > 31 * 24 * 60 * 60) {
    throw new Error("DMARC_REPORT_INVALID_DATE_RANGE");
  }
}

function validateResult(value: string, field: string) {
  if (!/^(pass|fail|none|neutral|temperror|permerror)$/i.test(value)) {
    throw new Error(`DMARC_REPORT_INVALID_${field}`);
  }
}

export function parseDmarcAggregateReport(
  input: string | Uint8Array,
  compressed = false,
): DmarcAggregateReport {
  const bytes =
    typeof input === "string" ? Buffer.from(input, "utf8") : Buffer.from(input);
  if (
    bytes.length >
    (compressed ? MAX_DMARC_ARCHIVE_BYTES : MAX_DMARC_REPORT_BYTES)
  ) {
    throw new Error("DMARC_REPORT_TOO_LARGE");
  }
  const xmlBytes = compressed
    ? gunzipSync(bytes, { maxOutputLength: MAX_DMARC_REPORT_BYTES + 1 })
    : bytes;
  if (xmlBytes.length > MAX_DMARC_REPORT_BYTES)
    throw new Error("DMARC_REPORT_EXPANSION_TOO_LARGE");
  const xml = xmlBytes.toString("utf8");
  if (!xml.includes("<feedback") || /<!DOCTYPE|<!ENTITY/i.test(xml))
    throw new Error("DMARC_REPORT_UNSAFE_XML");

  const reportMetadata = requiredText(xml, "report_metadata");
  const policy = requiredText(xml, "policy_published");
  const records = blocks(xml, "record").map((record) => {
    const row = requiredText(record, "row");
    const identifiers = requiredText(record, "identifiers");
    const auth = requiredText(record, "auth_results");
    const evaluated = requiredText(row, "policy_evaluated");
    const dkimBlock = blocks(auth, "dkim")[0];
    const spfBlock = blocks(auth, "spf")[0];
    const sourceIp = requiredText(row, "source_ip");
    const count = requiredNumber(row, "count");
    const disposition = requiredText(evaluated, "disposition").toLowerCase();
    const dkim = dkimBlock
      ? (text(dkimBlock, "result", false) ?? "none")
      : "none";
    const spf = spfBlock ? (text(spfBlock, "result", false) ?? "none") : "none";
    if (isIP(sourceIp) === 0) throw new Error("DMARC_REPORT_INVALID_SOURCE_IP");
    validateResult(disposition, "DISPOSITION");
    validateResult(dkim, "DKIM_RESULT");
    validateResult(spf, "SPF_RESULT");
    return {
      sourceIp,
      count,
      disposition,
      policyDisposition: text(evaluated, "disposition", false)
        ?.trim()
        .toLowerCase(),
      dkimAlignment: text(evaluated, "dkim", false)?.trim().toLowerCase(),
      spfAlignment: text(evaluated, "spf", false)?.trim().toLowerCase(),
      dkim,
      spf,
      headerFrom: requiredText(identifiers, "header_from"),
    };
  });
  if (records.length === 0) throw new Error("DMARC_REPORT_NO_RECORDS");
  const begin = requiredNumber(
    requiredText(reportMetadata, "date_range"),
    "begin",
  );
  const end = requiredNumber(requiredText(reportMetadata, "date_range"), "end");
  validateDateRange(begin, end);
  return {
    orgName: requiredText(reportMetadata, "org_name"),
    reportId: requiredText(reportMetadata, "report_id"),
    dateRange: { begin, end },
    policy: {
      domain: requiredText(policy, "domain"),
      adkim: text(policy, "adkim", false),
      aspf: text(policy, "aspf", false),
      p: text(policy, "p", false),
      pct: optionalNumber(policy, "pct"),
    },
    records,
  };
}
