import type { PrismaClient } from "@prisma/client";
import { parseFromAddress } from "~/server/utils/from-address";
import { sendOwnedSmtpRawEmail } from "./owned-smtp";

const PENDING_RETRY_AFTER_MS = 5 * 60 * 1000;

type DsnDb = Pick<PrismaClient, "deliveryRecipient" | "email" | "dsnEmission">;

type DsnRecipient = {
  id: string;
  emailId: string;
  teamId: number;
  address: string;
  attempt: number;
  status: string;
  errorCode: string | null;
};

type DsnEmail = {
  id: string;
  teamId: number;
  apiId: number | null;
  from: string;
  subject: string;
  headers: string | null;
};

export type DsnDecision = "PENDING" | "EMITTED" | "SUPPRESSED" | "FAILED";

function headerValues(raw: string | null) {
  if (!raw) return new Map<string, string>();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return new Map<string, string>();
    }
    return new Map(
      Object.entries(parsed).flatMap(([key, value]) =>
        typeof value === "string"
          ? [[key.toLowerCase(), value.toLowerCase()]]
          : [],
      ),
    );
  } catch {
    return new Map<string, string>();
  }
}

function suppressionReason(email: DsnEmail, recipient: DsnRecipient) {
  if (recipient.status !== "BOUNCED") return "RECIPIENT_NOT_BOUNCED";
  // apiId is set for both API-key and authenticated SMTP submissions. System
  // mail and dashboard-originated rows are deliberately not eligible for an
  // externally visible DSN until their own authenticated sender contract is
  // represented in the durable row.
  if (email.apiId == null) return "ORIGINAL_SENDER_NOT_API_AUTHENTICATED";
  if (email.teamId !== recipient.teamId) return "TENANT_MISMATCH";
  const from = parseFromAddress(email.from);
  if (!from) return "INVALID_ORIGINAL_SENDER";
  if (from.address === "") return "NULL_ORIGINAL_SENDER";

  const headers = headerValues(email.headers);
  const autoSubmitted = headers.get("auto-submitted");
  if (autoSubmitted && autoSubmitted !== "no") return "AUTO_SUBMITTED_ORIGINAL";
  if (headers.has("list-id")) return "LIST_MESSAGE";
  const precedence = headers.get("precedence");
  if (precedence === "bulk" || precedence === "list" || precedence === "junk") {
    return "BULK_OR_LIST_MESSAGE";
  }
  if (headers.has("x-auto-response-suppress"))
    return "AUTO_RESPONSE_SUPPRESSED";
  return null;
}

function sanitizeHeader(value: string) {
  return value.replace(/[\r\n]/g, " ").trim();
}

function buildDsnMessage(input: {
  dsnId: string;
  email: DsnEmail;
  recipient: DsnRecipient;
  transportMessageId: string;
}) {
  const from = parseFromAddress(input.email.from);
  if (!from) throw new Error("DSN sender is not a valid mailbox");
  const boundary = `=_dz23_dsn_${input.dsnId}`;
  const diagnostic = sanitizeHeader(
    input.recipient.errorCode ?? "POSTFIX_BOUNCED",
  );
  const originalSubject = sanitizeHeader(input.email.subject).slice(0, 200);
  const lines = [
    `From: <>`,
    `To: ${from.address}`,
    `Subject: Delivery Status Notification (Failure)${originalSubject ? `: ${originalSubject}` : ""}`,
    `Auto-Submitted: auto-generated`,
    `Message-ID: <${input.transportMessageId.slice(1, -1)}>`,
    `MIME-Version: 1.0`,
    `Content-Type: multipart/report; report-type=delivery-status; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "",
    `Your message could not be delivered to ${input.recipient.address}.`,
    "",
    `Original subject: ${originalSubject || "(none)"}`,
    `Failure code: ${diagnostic}`,
    "",
    `--${boundary}`,
    "Content-Type: message/delivery-status",
    "",
    "Reporting-MTA: dns; dz23.local",
    `Original-Envelope-Id: ${input.email.id}`,
    "",
    `Final-Recipient: rfc822; ${input.recipient.address}`,
    "Action: failed",
    "Status: 5.0.0",
    `Diagnostic-Code: smtp; ${diagnostic}`,
    "",
    `--${boundary}--`,
    "",
  ];
  return lines.join("\r\n");
}

async function findRecipient(
  db: DsnDb,
  input: { emailId: string; address: string; attempt: number },
) {
  return db.deliveryRecipient.findUnique({
    where: {
      emailId_address_attempt: {
        emailId: input.emailId,
        address: input.address,
        attempt: input.attempt,
      },
    },
    select: {
      id: true,
      emailId: true,
      teamId: true,
      address: true,
      attempt: true,
      status: true,
      errorCode: true,
    },
  }) as Promise<DsnRecipient | null>;
}

/**
 * Emits one authenticated internal DSN for one terminal bounce. Every
 * suppression is persisted too, so replayed Postfix logs cannot turn into
 * unbounded backscatter attempts. The original message body is never loaded.
 */
export async function emitAuthenticatedDsn(
  db: DsnDb,
  input: { emailId: string; address: string; attempt: number },
) {
  const recipient = await findRecipient(db, input);
  if (!recipient)
    return { decision: "SUPPRESSED" as const, reason: "RECIPIENT_NOT_FOUND" };

  const existing = await db.dsnEmission.findUnique({
    where: { deliveryRecipientId: recipient.id },
  });
  if (existing) {
    if (
      existing.decision === "PENDING" &&
      Date.now() - existing.updatedAt.getTime() > PENDING_RETRY_AFTER_MS
    ) {
      const claimed = await db.dsnEmission.updateMany({
        where: {
          id: existing.id,
          decision: "PENDING",
          updatedAt: { lt: new Date(Date.now() - PENDING_RETRY_AFTER_MS) },
        },
        data: { updatedAt: new Date() },
      });
      if (claimed.count !== 1) return existing;
    } else {
      return existing;
    }
  }

  const email = (await db.email.findUnique({
    where: { id: recipient.emailId },
    select: {
      id: true,
      teamId: true,
      apiId: true,
      from: true,
      subject: true,
      headers: true,
    },
  })) as DsnEmail | null;
  if (!email)
    return { decision: "SUPPRESSED" as const, reason: "EMAIL_NOT_FOUND" };

  const reason = suppressionReason(email, recipient);
  if (reason) {
    return db.dsnEmission.upsert({
      where: { deliveryRecipientId: recipient.id },
      create: {
        deliveryRecipientId: recipient.id,
        emailId: recipient.emailId,
        teamId: recipient.teamId,
        attempt: recipient.attempt,
        decision: "SUPPRESSED",
        reason,
      },
      update: {},
    });
  }

  const dsnId = `dsn-${recipient.id}`;
  const transportMessageId = `<${dsnId}@dz23.local>`;
  let claim = existing;
  try {
    if (!claim) {
      claim = await db.dsnEmission.create({
        data: {
          deliveryRecipientId: recipient.id,
          emailId: recipient.emailId,
          teamId: recipient.teamId,
          attempt: recipient.attempt,
          decision: "PENDING",
        },
      });
    }
  } catch {
    return (
      (await db.dsnEmission.findUnique({
        where: { deliveryRecipientId: recipient.id },
      })) ?? { decision: "PENDING" as const, reason: "CLAIM_RACE" }
    );
  }

  try {
    await sendOwnedSmtpRawEmail({
      raw: buildDsnMessage({ dsnId, email, recipient, transportMessageId }),
      envelopeFrom: "",
      to: [parseFromAddress(email.from)!.address],
      transportMessageId,
    });
    return db.dsnEmission.update({
      where: { id: claim.id },
      data: { decision: "EMITTED", transportMessageId },
    });
  } catch (error) {
    await db.dsnEmission.update({
      where: { id: claim.id },
      data: {
        decision: "FAILED",
        reason:
          error instanceof Error
            ? error.message.slice(0, 240)
            : "SMTP_SUBMISSION_FAILED",
      },
    });
    return { decision: "FAILED" as const, reason: "SMTP_SUBMISSION_FAILED" };
  }
}
