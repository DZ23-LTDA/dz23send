import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { parseDmarcAggregateReport } from "./dmarc-report-parser";

const REPORT = `<?xml version="1.0"?><feedback><report_metadata><org_name>Example ISP</org_name><report_id>r-1</report_id><date_range><begin>1700000000</begin><end>1700003600</end></date_range></report_metadata><policy_published><domain>example.test</domain><p>none</p><pct>100</pct></policy_published><record><row><source_ip>192.0.2.1</source_ip><count>2</count><policy_evaluated><disposition>none</disposition><dkim>pass</dkim><spf>pass</spf></policy_evaluated></row><identifiers><header_from>example.test</header_from></identifiers><auth_results><dkim><domain>example.test</domain><result>pass</result></dkim><spf><domain>example.test</domain><result>pass</result></spf></auth_results></record></feedback>`;

describe("DMARC aggregate report parser", () => {
  it("parses bounded XML and gzip input", () => {
    expect(parseDmarcAggregateReport(REPORT).records[0]).toMatchObject({
      sourceIp: "192.0.2.1",
      count: 2,
      disposition: "none",
    });
    expect(
      parseDmarcAggregateReport(gzipSync(Buffer.from(REPORT)), true).reportId,
    ).toBe("r-1");
  });

  it("rejects unsafe XML and oversized expansion", () => {
    expect(() =>
      parseDmarcAggregateReport("<!DOCTYPE feedback><feedback />"),
    ).toThrow("DMARC_REPORT_UNSAFE_XML");
    expect(() =>
      parseDmarcAggregateReport(
        `<feedback>${"x".repeat(5 * 1024 * 1024)}</feedback>`,
      ),
    ).toThrow("DMARC_REPORT_TOO_LARGE");
  });

  it("rejects invalid source IP, result and report window", () => {
    expect(() =>
      parseDmarcAggregateReport(REPORT.replace("192.0.2.1", "not-an-ip")),
    ).toThrow("DMARC_REPORT_INVALID_SOURCE_IP");
    expect(() =>
      parseDmarcAggregateReport(
        REPORT.replace("<disposition>none", "<disposition>unknown"),
      ),
    ).toThrow("DMARC_REPORT_INVALID_DISPOSITION");
    expect(() =>
      parseDmarcAggregateReport(REPORT.replace("1700003600", "1700000000")),
    ).toThrow("DMARC_REPORT_INVALID_DATE_RANGE");
  });
});
