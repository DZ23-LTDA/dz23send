import nodemailer from "nodemailer";
import { env } from "~/env";
import { EmailContent } from "~/types";
import { logger } from "~/server/logger/log";
import { buildHeaders } from "~/server/utils/email-headers";
import { parseFromAddress } from "~/server/utils/from-address";

function booleanEnv(value: boolean | string | undefined) {
  return value === true || value === "true";
}

/**
 * Sends through the DZ23-operated SMTP boundary.
 *
 * The caller owns durable outbox state and retries. This adapter only builds
 * the RFC message and submits one attempt to the configured local MTA.
 */
export async function sendOwnedSmtpEmail({
  to,
  from,
  subject,
  replyTo,
  cc,
  bcc,
  text,
  html,
  attachments,
  unsubUrl,
  isBulk,
  inReplyToMessageId,
  emailId,
  transportMessageId,
  headers,
}: Partial<EmailContent> & {
  attachments?: { filename: string; content: string }[];
  cc?: string[];
  bcc?: string[];
  replyTo?: string[];
  to?: string[];
  unsubUrl?: string;
  isBulk?: boolean;
  inReplyToMessageId?: string;
  emailId?: string;
  /** Durable per-attempt ID, persisted before DATA for reconciliation. */
  transportMessageId?: string;
  /** Kept in the transport contract while callers migrate from the old adapter. */
  region?: string;
  configurationSetName?: string;
  sesTenantId?: string | null;
}) {
  if (env.NODE_ENV === "production" && env.DZ23_MAIL_TRANSPORT !== "smtp") {
    throw new Error("Production requires the DZ23 SMTP transport");
  }

  const parsedFrom = from ? parseFromAddress(from) : undefined;
  if (!parsedFrom) {
    throw new Error("From email is invalid");
  }

  const { message: messageStream } = await nodemailer
    .createTransport({ streamTransport: true })
    .sendMail({
      from: { name: parsedFrom.name, address: parsedFrom.address },
      ...(transportMessageId
        ? { messageId: transportMessageId }
        : emailId
          ? { messageId: `<${emailId}@dz23.local>` }
          : {}),
      to,
      subject,
      html,
      attachments: attachments?.map((attachment) => ({
        filename: attachment.filename,
        content: attachment.content,
        encoding: "base64",
      })),
      text,
      replyTo,
      cc,
      // BCC belongs only in the SMTP envelope. Including it while rendering
      // the raw MIME causes streamTransport to expose the private recipient
      // as a `Bcc:` header before the message reaches the MTA.
      headers: buildHeaders({
        emailId,
        headers,
        unsubUrl,
        isBulk,
        inReplyToMessageId,
      }),
    });

  const chunks = [];
  for await (const chunk of messageStream) {
    chunks.push(chunk);
  }

  return sendOwnedSmtpRawEmail({
    raw: Buffer.concat(chunks).toString("utf8"),
    envelopeFrom: parsedFrom.address,
    to: [...(to ?? []), ...(cc ?? []), ...(bcc ?? [])],
    emailId,
    transportMessageId,
  });
}

/** Submits an already-rendered RFC message through the DZ23-operated MTA. */
export async function sendOwnedSmtpRawEmail({
  raw,
  envelopeFrom,
  to,
  emailId,
  transportMessageId,
}: {
  raw: string;
  envelopeFrom?: string;
  to: string[];
  emailId?: string;
  transportMessageId?: string;
}) {
  if (!raw || to.length === 0)
    throw new Error("SMTP message requires raw content and recipients");
  if (to.some((recipient) => /[\r\n]/.test(recipient)))
    throw new Error("SMTP recipient is invalid");
  if (envelopeFrom && /[\r\n]/.test(envelopeFrom))
    throw new Error("SMTP envelope sender is invalid");

  const smtpTransport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: booleanEnv(env.SMTP_SECURE as boolean | string | undefined),
    ...(env.SMTP_PASSWORD
      ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } }
      : {}),
    ignoreTLS:
      booleanEnv(env.SMTP_IGNORE_TLS as boolean | string | undefined) ||
      (env.NODE_ENV !== "production" &&
        !booleanEnv(env.SMTP_SECURE as boolean | string | undefined)),
    tls: { rejectUnauthorized: env.NODE_ENV === "production" },
  });

  const response = await smtpTransport.sendMail({
    raw: Buffer.from(raw, "utf8"),
    envelope: {
      from: envelopeFrom ?? "",
      to,
    },
  });
  const acceptedMessageId =
    transportMessageId ??
    (emailId ? `<${emailId}@dz23.local>` : response.messageId);
  logger.info({ messageId: acceptedMessageId }, "Email accepted by DZ23 SMTP");
  return acceptedMessageId;
}
