import { beforeEach, describe, expect, it, vi } from "vitest";

const { findFirstOrThrow, upsert } = vi.hoisted(() => ({
  findFirstOrThrow: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock("~/server/db", () => ({
  db: {
    domain: { findFirstOrThrow },
    mailAuthReport: { upsert },
  },
}));

import {
  ingestDmarcAggregateReport,
  ingestTlsRptReport,
} from "./mail-auth-report-service";

const DMARC_REPORT = `<?xml version="1.0"?><feedback><report_metadata><org_name>Example ISP</org_name><report_id>r-tenant-1</report_id><date_range><begin>1700000000</begin><end>1700003600</end></date_range></report_metadata><policy_published><domain>example.test</domain><p>none</p></policy_published><record><row><source_ip>192.0.2.1</source_ip><count>2</count><policy_evaluated><disposition>none</disposition><dkim>pass</dkim><spf>pass</spf></policy_evaluated></row><identifiers><header_from>example.test</header_from></identifiers><auth_results><dkim><domain>example.test</domain><result>pass</result></dkim><spf><domain>example.test</domain><result>pass</result></spf></auth_results></record></feedback>`;

const TLS_REPORT = JSON.stringify({
  "organization-name": "Example ISP",
  "report-id": "tls-tenant-1",
  "date-range": {
    "start-datetime": "2026-12-14T00:00:00Z",
    "end-datetime": "2026-12-15T00:00:00Z",
  },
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

describe("mail authentication report persistence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("persists a sanitized DMARC aggregate and is idempotent by tenant/report", async () => {
    findFirstOrThrow.mockResolvedValue({ id: 7, name: "example.test" });
    upsert.mockResolvedValue({ id: "stored" });

    await expect(
      ingestDmarcAggregateReport({
        teamId: 42,
        domainId: 7,
        input: DMARC_REPORT,
      }),
    ).resolves.toEqual({ id: "stored" });

    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          teamId_type_reportId: {
            teamId: 42,
            type: "DMARC",
            reportId: "r-tenant-1",
          },
        },
        create: expect.objectContaining({
          teamId: 42,
          domainId: 7,
          recordCount: 1,
          successfulSessions: 2,
        }),
      }),
    );
    expect(JSON.stringify(upsert.mock.calls[0]?.[0])).not.toContain(
      "192.0.2.1",
    );
  });

  it("persists TLS-RPT session totals without trusting a foreign domain", async () => {
    findFirstOrThrow.mockResolvedValue({ id: 7, name: "example.test" });
    upsert.mockResolvedValue({ id: "tls-stored" });

    await ingestTlsRptReport({
      teamId: 42,
      domainId: 7,
      input: TLS_REPORT,
    });

    expect(upsert.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({
        create: expect.objectContaining({
          teamId: 42,
          domainId: 7,
          type: "TLS_RPT",
          successfulSessions: 8,
          failedSessions: 1,
        }),
      }),
    );
  });

  it("rejects a DMARC report for a domain outside the authenticated tenant", async () => {
    findFirstOrThrow.mockResolvedValue({ id: 9, name: "other.test" });

    await expect(
      ingestDmarcAggregateReport({
        teamId: 42,
        domainId: 7,
        input: DMARC_REPORT,
      }),
    ).rejects.toThrow("DMARC_REPORT_DOMAIN_MISMATCH");
    expect(upsert).not.toHaveBeenCalled();
  });

  it("uses the database supplied by the mailbox boundary", async () => {
    const scopedFindFirstOrThrow = vi
      .fn()
      .mockResolvedValue({ id: 7, name: "example.test" });
    const scopedUpsert = vi.fn().mockResolvedValue({ id: "scoped-stored" });
    const scopedDatabase = {
      domain: { findFirstOrThrow: scopedFindFirstOrThrow },
      mailAuthReport: { upsert: scopedUpsert },
    } as never;

    await expect(
      ingestDmarcAggregateReport({
        teamId: 42,
        domainId: 7,
        input: DMARC_REPORT,
        database: scopedDatabase,
      }),
    ).resolves.toEqual({ id: "scoped-stored" });
    expect(scopedFindFirstOrThrow).toHaveBeenCalledTimes(2);
    expect(scopedUpsert).toHaveBeenCalledOnce();
    expect(findFirstOrThrow).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });
});
