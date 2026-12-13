import nodemailer from "nodemailer";
import { env } from "~/env";
import { EmailContent } from "~/types";
import { logger } from "~/server/logger/log";
import { buildHeaders } from "~/server/utils/email-headers";
import { parseFromAddress } from "~/server/utils/from-address";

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
      ...(emailId ? { messageId: `<${emailId}@dz23.local>` } : {}),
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
      bcc,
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

  const smtpTransport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    ...(env.SMTP_PASSWORD
      ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } }
      : {}),
    ignoreTLS: env.SMTP_IGNORE_TLS || (env.NODE_ENV !== "production" && !env.SMTP_SECURE),
    tls: { rejectUnauthorized: env.NODE_ENV === "production" },
  });

  const response = await smtpTransport.sendMail({
    raw: Buffer.concat(chunks),
    envelope: {
      from: parsedFrom.address,
      to: [...(to ?? []), ...(cc ?? []), ...(bcc ?? [])],
    },
  });
  const transportMessageId = emailId
    ? `<${emailId}@dz23.local>`
    : response.messageId;
  logger.info({ messageId: transportMessageId }, "Email accepted by DZ23 SMTP");
  return transportMessageId;
}
