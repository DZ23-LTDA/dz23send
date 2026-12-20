import { beforeEach, describe, expect, it, vi } from "vitest";

const { domainFindFirst, ingestDmarc, ingestTls } = vi.hoisted(() => ({
  domainFindFirst: vi.fn(),
  ingestDmarc: vi.fn(),
  ingestTls: vi.fn(),
}));

vi.mock("~/server/db", () => ({
  db: { domain: { findFirst: domainFindFirst } },
}));
vi.mock("./mail-auth-report-service", () => ({
  ingestDmarcAggregateReport: ingestDmarc,
  ingestTlsRptReport: ingestTls,
}));

import {
  ingestAuthenticationReportFromMailbox,
  MAX_AUTH_REPORT_MESSAGE_BYTES,
} from "./mail-auth-report-ingestion";

const DMARC_XML = `<?xml version="1.0"?><feedback><report_metadata><org_name>Example ISP</org_name><report_id>r-mime-1</report_id><date_range><begin>1700000000</begin><end>1700003600</end></date_range></report_metadata><policy_published><domain>example.test</domain><p>none</p></policy_published><record><row><source_ip>192.0.2.1</source_ip><count>1</count><policy_evaluated><disposition>none</disposition><dkim>pass</dkim><spf>pass</spf></policy_evaluated></row><identifiers><header_from>example.test</header_from></identifiers><auth_results><dkim><result>pass</result></dkim><spf><result>pass</result></spf></auth_results></record></feedback>`;

function mimeAttachment(
  contentType: string,
  filename: string,
  content: string,
) {
  return [
    "From: reports@example.net",
    "To: postmaster@example.test",
    "MIME-Version: 1.0",
    'Content-Type: multipart/mixed; boundary="dz23-report"',
    "",
    "--dz23-report",
    "Content-Type: text/plain",
    "",
    "automated report",
    "--dz23-report",
    `Content-Type: ${contentType}`,
    `Content-Disposition: attachment; filename="${filename}"`,
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(content, "utf8").toString("base64"),
    "--dz23-report--",
    "",
  ].join("\r\n");
}

describe("mail authentication report ingestion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("extracts a DMARC XML attachment only for an owned postmaster role", async () => {
    domainFindFirst.mockResolvedValue({ id: 7 });
    ingestDmarc.mockResolvedValue({ reportId: "r-mime-1" });

    await expect(
      ingestAuthenticationReportFromMailbox(
        {
          teamId: 42,
          mailboxAddress: "postmaster@example.test",
          raw: mimeAttachment("application/xml", "report.xml", DMARC_XML),
        },
        { domain: { findFirst: domainFindFirst } } as never,
      ),
    ).resolves.toEqual({
      status: "INGESTED",
      type: "DMARC",
      reportId: "r-mime-1",
    });
    expect(ingestDmarc).toHaveBeenCalledWith(
      expect.objectContaining({ teamId: 42, domainId: 7, compressed: false }),
    );
  });

  it("keeps ordinary mailbox delivery out of report ingestion", async () => {
    await expect(
      ingestAuthenticationReportFromMailbox({
        teamId: 42,
        mailboxAddress: "box@example.test",
        raw: "not a report",
      }),
    ).resolves.toEqual({ status: "IGNORED", reason: "NOT_REPORT_ROLE" });
    expect(domainFindFirst).not.toHaveBeenCalled();
    expect(ingestTls).not.toHaveBeenCalled();
  });

  it("rejects an oversized report before MIME parsing or database access", async () => {
    await expect(
      ingestAuthenticationReportFromMailbox({
        teamId: 42,
        mailboxAddress: "postmaster@example.test",
        raw: "x".repeat(MAX_AUTH_REPORT_MESSAGE_BYTES + 1),
      }),
    ).resolves.toEqual({
      status: "REJECTED",
      reason: "REPORT_MESSAGE_TOO_LARGE",
    });
    expect(domainFindFirst).not.toHaveBeenCalled();
    expect(ingestDmarc).not.toHaveBeenCalled();
  });

  it("does not treat malformed multi-at addresses as report roles", async () => {
    await expect(
      ingestAuthenticationReportFromMailbox({
        teamId: 42,
        mailboxAddress: "postmaster@nested@example.test",
        raw: "not a report",
      }),
    ).resolves.toEqual({ status: "IGNORED", reason: "NOT_REPORT_ROLE" });
    expect(domainFindFirst).not.toHaveBeenCalled();
  });
});
