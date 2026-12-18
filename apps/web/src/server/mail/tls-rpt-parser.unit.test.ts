import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { parseTlsRptReport } from "./tls-rpt-parser";

const REPORT = JSON.stringify({
  "organization-name": "Example ISP",
  "report-id": "tls-1",
  "date-range": {
    "start-datetime": "2026-12-14T00:00:00Z",
    "end-datetime": "2026-12-15T00:00:00Z",
  },
  "contact-info": "mailto:postmaster@example.test",
  policies: [
    {
      policy: { "policy-type": "tlsa", "policy-string": ["mx:example.test"] },
      summary: {
        "total-successful-session-count": 8,
        "total-failure-session-count": 1,
      },
    },
  ],
});

describe("TLS-RPT parser", () => {
  it("parses bounded JSON and gzip input", () => {
    expect(parseTlsRptReport(REPORT).policies[0]).toMatchObject({
      policyType: "tlsa",
      totalSuccessfulSessions: 8,
      totalFailedSessions: 1,
    });
    expect(
      parseTlsRptReport(gzipSync(Buffer.from(REPORT)), true).reportId,
    ).toBe("tls-1");
  });

  it("rejects malformed, empty and oversized reports", () => {
    expect(() => parseTlsRptReport("not-json")).toThrow("TLS_RPT_INVALID_JSON");
    expect(() =>
      parseTlsRptReport(
        JSON.stringify({
          "organization-name": "x",
          "report-id": "x",
          "date-range": {},
        }),
      ),
    ).toThrow("TLS_RPT_NO_POLICIES");
    expect(() => parseTlsRptReport("x".repeat(5 * 1024 * 1024 + 1))).toThrow(
      "TLS_RPT_REPORT_TOO_LARGE",
    );
    expect(() =>
      parseTlsRptReport(REPORT.replace("2026-12-15", "2026-12-13")),
    ).toThrow("TLS_RPT_INVALID_DATE_RANGE");
  });
});
