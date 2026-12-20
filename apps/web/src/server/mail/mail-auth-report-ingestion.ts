import type { PrismaClient } from "@prisma/client";
import { simpleParser } from "mailparser";
import { db } from "~/server/db";
import {
  ingestDmarcAggregateReport,
  ingestTlsRptReport,
} from "./mail-auth-report-service";

export type MailAuthReportIngestionResult =
  | { status: "INGESTED"; type: "DMARC" | "TLS_RPT"; reportId: string }
  | { status: "IGNORED"; reason: "NOT_REPORT_ROLE" | "NO_REPORT_ATTACHMENT" }
  | { status: "REJECTED"; reason: string };

/** Mailbox workers can call this service outside the SMTP size guard. */
export const MAX_AUTH_REPORT_MESSAGE_BYTES = 25 * 1024 * 1024;

function reportRole(
  address: string,
): { type: "DMARC" | "TLS_RPT"; domainName: string } | undefined {
  const parts = address.trim().toLowerCase().split("@");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return undefined;
  if (parts[0] === "postmaster") return { type: "DMARC", domainName: parts[1] };
  if (parts[0] === "tlsrpt") return { type: "TLS_RPT", domainName: parts[1] };
  return undefined;
}

function attachmentMatches(
  type: "DMARC" | "TLS_RPT",
  contentType: string,
  filename: string,
) {
  const normalizedType = contentType.toLowerCase().split(";", 1)[0]?.trim();
  const normalizedName = filename.toLowerCase();
  if (type === "DMARC") {
    return (
      normalizedType === "application/xml" ||
      normalizedType === "text/xml" ||
      normalizedType === "application/gzip" ||
      normalizedType === "application/x-gzip" ||
      normalizedName.endsWith(".xml") ||
      normalizedName.endsWith(".xml.gz")
    );
  }
  return (
    normalizedType === "application/tlsrpt+json" ||
    normalizedType === "application/json" ||
    normalizedType === "application/gzip" ||
    normalizedType === "application/x-gzip" ||
    normalizedName.endsWith(".json") ||
    normalizedName.endsWith(".json.gz")
  );
}

/**
 * Ingests a report delivered to a tenant-owned role mailbox. The raw RFC822
 * message is parsed in memory only; persistence is delegated to the bounded,
 * tenant-scoped report service.
 */
export async function ingestAuthenticationReportFromMailbox(
  input: { teamId: number; mailboxAddress: string; raw: string },
  database: PrismaClient = db,
): Promise<MailAuthReportIngestionResult> {
  const role = reportRole(input.mailboxAddress);
  if (!role) return { status: "IGNORED", reason: "NOT_REPORT_ROLE" };
  if (Buffer.byteLength(input.raw, "utf8") > MAX_AUTH_REPORT_MESSAGE_BYTES)
    return { status: "REJECTED", reason: "REPORT_MESSAGE_TOO_LARGE" };

  const domain = await database.domain.findFirst({
    where: { teamId: input.teamId, name: role.domainName },
    select: { id: true },
  });
  if (!domain) return { status: "REJECTED", reason: "REPORT_DOMAIN_NOT_OWNED" };

  let parsed: Awaited<ReturnType<typeof simpleParser>>;
  try {
    parsed = await simpleParser(input.raw);
  } catch {
    return { status: "REJECTED", reason: "REPORT_MIME_INVALID" };
  }
  const attachment = parsed.attachments.find((candidate) =>
    attachmentMatches(
      role.type,
      candidate.contentType,
      candidate.filename ?? "",
    ),
  );
  if (!attachment) return { status: "IGNORED", reason: "NO_REPORT_ATTACHMENT" };

  try {
    const report =
      role.type === "DMARC"
        ? await ingestDmarcAggregateReport({
            teamId: input.teamId,
            domainId: domain.id,
            input: attachment.content,
            database,
            compressed: /gzip|\.gz$/i.test(
              `${attachment.contentType} ${attachment.filename ?? ""}`,
            ),
          })
        : await ingestTlsRptReport({
            teamId: input.teamId,
            domainId: domain.id,
            input: attachment.content,
            database,
            compressed: /gzip|\.gz$/i.test(
              `${attachment.contentType} ${attachment.filename ?? ""}`,
            ),
          });
    return { status: "INGESTED", type: role.type, reportId: report.reportId };
  } catch (error) {
    return {
      status: "REJECTED",
      reason: error instanceof Error ? error.message : "REPORT_INVALID",
    };
  }
}
