import { MailAuthReportType, Prisma, type PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { db } from "~/server/db";
import {
  parseDmarcAggregateReport,
  type DmarcAggregateReport,
} from "./dmarc-report-parser";
import { parseTlsRptReport, type TlsRptReport } from "./tls-rpt-parser";

type ReportDatabase = Pick<PrismaClient, "domain" | "mailAuthReport">;

type ReportInput = {
  teamId: number;
  domainId: number;
  input: string | Uint8Array;
  compressed?: boolean;
  /** Keeps mailbox ingestion and persistence on the same tenant-scoped client. */
  database?: ReportDatabase;
};

async function assertOwnedDomain(
  database: ReportDatabase,
  teamId: number,
  domainId: number,
) {
  return database.domain.findFirstOrThrow({
    where: { id: domainId, teamId },
    select: { id: true, name: true },
  });
}

function dmarcSummary(report: DmarcAggregateReport): Prisma.InputJsonValue {
  const resultCounts = report.records.reduce<Record<string, number>>(
    (counts, record) => {
      const key = `${record.dkim}/${record.spf}`;
      counts[key] = (counts[key] ?? 0) + record.count;
      return counts;
    },
    {},
  );
  return {
    policyDomain: report.policy.domain,
    policy: report.policy.p ?? null,
    percentage: report.policy.pct ?? null,
    resultCounts,
  };
}

function tlsSummary(report: TlsRptReport): Prisma.InputJsonValue {
  return {
    policies: report.policies.map((policy) => ({
      policyType: policy.policyType,
      policyString: policy.policyString,
      successfulSessions: policy.totalSuccessfulSessions,
      failedSessions: policy.totalFailedSessions,
    })),
  };
}

async function persistReport(input: {
  database: ReportDatabase;
  teamId: number;
  domainId: number;
  type: MailAuthReportType;
  reportId: string;
  organizationName: string;
  periodStart: Date;
  periodEnd: Date;
  recordCount: number;
  successfulSessions: number;
  failedSessions: number;
  summary: Prisma.InputJsonValue;
}) {
  await assertOwnedDomain(input.database, input.teamId, input.domainId);
  return input.database.mailAuthReport.upsert({
    where: {
      teamId_type_reportId: {
        teamId: input.teamId,
        type: input.type,
        reportId: input.reportId,
      },
    },
    create: { id: randomUUID(), ...input },
    update: {
      domainId: input.domainId,
      organizationName: input.organizationName,
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      recordCount: input.recordCount,
      successfulSessions: input.successfulSessions,
      failedSessions: input.failedSessions,
      summary: input.summary,
    },
  });
}

export async function ingestDmarcAggregateReport(input: ReportInput) {
  const database = input.database ?? db;
  const report = parseDmarcAggregateReport(input.input, input.compressed);
  const domain = await assertOwnedDomain(
    database,
    input.teamId,
    input.domainId,
  );
  if (report.policy.domain.toLowerCase() !== domain.name.toLowerCase()) {
    throw new Error("DMARC_REPORT_DOMAIN_MISMATCH");
  }
  return persistReport({
    database,
    teamId: input.teamId,
    domainId: input.domainId,
    type: MailAuthReportType.DMARC,
    reportId: report.reportId,
    organizationName: report.orgName,
    periodStart: new Date(report.dateRange.begin * 1000),
    periodEnd: new Date(report.dateRange.end * 1000),
    recordCount: report.records.length,
    successfulSessions: report.records.reduce(
      (total, record) =>
        total +
        (record.dkim === "pass" && record.spf === "pass" ? record.count : 0),
      0,
    ),
    failedSessions: report.records.reduce(
      (total, record) =>
        total +
        (record.dkim === "fail" || record.spf === "fail" ? record.count : 0),
      0,
    ),
    summary: dmarcSummary(report),
  });
}

export async function ingestTlsRptReport(input: ReportInput) {
  const database = input.database ?? db;
  const report = parseTlsRptReport(input.input, input.compressed);
  await assertOwnedDomain(database, input.teamId, input.domainId);
  const successfulSessions = report.policies.reduce(
    (total, policy) => total + policy.totalSuccessfulSessions,
    0,
  );
  const failedSessions = report.policies.reduce(
    (total, policy) => total + policy.totalFailedSessions,
    0,
  );
  return persistReport({
    database,
    teamId: input.teamId,
    domainId: input.domainId,
    type: MailAuthReportType.TLS_RPT,
    reportId: report.reportId,
    organizationName: report.organizationName,
    periodStart: new Date(report.dateRange.start),
    periodEnd: new Date(report.dateRange.end),
    recordCount: report.policies.length,
    successfulSessions,
    failedSessions,
    summary: tlsSummary(report),
  });
}
