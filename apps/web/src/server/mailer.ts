import { env } from "~/env";
import { isSelfHosted } from "~/utils/common";
import { db } from "./db";
import { getDomains } from "./service/domain-service";
import { sendEmail } from "./service/email-service";
import { logger } from "./logger/log";
import { renderOtpEmail, renderTeamInviteEmail } from "./email-templates";
import { toPlainHtml } from "~/server/utils/email-content";
import { sendOwnedSmtpEmail } from "~/server/mail/owned-smtp";
import { ProductModule } from "@prisma/client";
import { assertModuleKillSwitchEnabled } from "./billing/module-entitlements";

export async function sendSignUpEmail(
  email: string,
  token: string,
  url: string,
) {
  const { host } = new URL(url);

  if (env.NODE_ENV === "development") {
    // Magic-link URLs and OTPs are credentials. Never place them, or the
    // recipient address, in logs—even in development where logs are often
    // forwarded to shared consoles.
    logger.info({ host, mailType: "sign_in" }, "Sending sign in email");
    return;
  }

  const subject = "Sign in to DZ23";

  // Use jsx-email template for beautiful HTML
  const html = await renderOtpEmail({
    otpCode: token.toUpperCase(),
    loginUrl: url,
    hostName: host,
  });

  // Fallback text version
  const text = `Hey,\n\nYou can sign in to DZ23 by clicking the below URL:\n${url}\n\nYou can also use this OTP: ${token}\n\nThanks,\nDZ23 Team`;

  await sendPrivateMail(email, subject, text, html);
}

export async function sendTeamInviteEmail(
  email: string,
  url: string,
  teamName: string,
) {
  if (env.NODE_ENV === "development") {
    const { host } = new URL(url);
    // Invitation URLs are bearer credentials. Keep development logs
    // diagnostic without exposing the link, recipient, or team metadata.
    logger.info({ host, mailType: "team_invite" }, "Sending team invite email");
    return;
  }

  const subject = "You have been invited to join DZ23";

  // Use jsx-email template for beautiful HTML
  const html = await renderTeamInviteEmail({
    teamName,
    inviteUrl: url,
  });

  // Fallback text version
  const text = `Hey,\n\nYou have been invited to join the team ${teamName} on DZ23.\n\nYou can accept the invitation by clicking the below URL:\n${url}\n\nThanks,\nDZ23 Team`;

  await sendPrivateMail(email, subject, text, html);
}

// Keep sign-in codes and invite links in the queue only, never in the team's log.
async function sendPrivateMail(
  email: string,
  subject: string,
  text: string,
  html: string,
) {
  assertModuleKillSwitchEnabled(ProductModule.SEND);
  if (isSelfHosted()) return sendMail(email, subject, text, html);

  if (!env.FROM_EMAIL) {
    throw new Error("FROM_EMAIL is required for DZ23 SMTP system mail");
  }

  try {
    await sendOwnedSmtpEmail({
      to: [email],
      from: env.FROM_EMAIL,
      subject,
      text,
      html,
    });
    logger.info("Email sent using DZ23 SMTP");
  } catch (error) {
    logger.error({ err: error }, "Error sending email using DZ23 SMTP");
  }
}

export async function sendSubscriptionConfirmationEmail(email: string) {
  if (!env.FOUNDER_EMAIL) {
    logger.error("FOUNDER_EMAIL not configured");
    return;
  }

  const subject = "Thanks for subscribing to DZ23";
  const text = `Hey,\n\nThanks for subscribing to DZ23. Our team is here to help with your email infrastructure, delivery, and API setup.\n\nReply to this email if you need help.\n\nCheers,\nDZ23 Team`;
  const html = text.replace(/\n/g, "<br />");

  await sendMail(email, subject, text, html, undefined, env.FOUNDER_EMAIL);
}

export async function sendMail(
  email: string,
  subject: string,
  text: string,
  html: string,
  replyTo?: string,
  fromOverride?: string,
) {
  assertModuleKillSwitchEnabled(ProductModule.SEND);
  if (isSelfHosted()) {
    logger.info("Sending email using self hosted");
    /* 
      Self hosted so checking if we can send using one of the available domain
      Assuming self hosted will have only one team
      TODO: fix this
     */
    const team = await db.team.findFirst({});
    if (!team) {
      logger.error("No team found");
      return;
    }

    const domains = await getDomains(team.id);

    if (domains.length === 0 || !domains[0]) {
      logger.error("No domains found");
      return;
    }

    const availableDomains = domains.map((d) => d.name);
    const domain = domains[0];

    const candidateFroms = [
      fromOverride,
      env.FROM_EMAIL,
      `hello@${domain.name}`,
    ].filter((value): value is string => Boolean(value));

    const selectedFrom =
      candidateFroms.find((address) => {
        const domainPart = address.split("@")[1];
        return domainPart ? availableDomains.includes(domainPart) : false;
      }) ?? `hello@${domain.name}`;

    await sendEmail({
      teamId: team.id,
      to: email,
      from: selectedFrom,
      subject,
      text,
      html,
      replyTo,
      // System emails (sign-in codes, invites) are sent under the team, so
      // keep their contents out of the team's email log.
      storeBody: false,
    });
  } else if (env.FROM_EMAIL || fromOverride) {
    const fromAddress = fromOverride ?? env.FROM_EMAIL!;
    await sendOwnedSmtpEmail({
      to: [email],
      from: fromAddress,
      subject,
      text,
      html,
      replyTo: replyTo ? [replyTo] : undefined,
    });
    logger.info("Email sent using DZ23 SMTP");
  } else {
    throw new Error("FROM_EMAIL is required for DZ23 SMTP system mail");
  }
}

/** Emails the founder about new feedback. Errors are the caller's to log. */
export async function sendFeedbackNotification(feedback: {
  id: string;
  email: string;
  name: string | null;
  userId: number | null;
  teamId: number | null;
  teamName: string | null;
  message: string;
}) {
  assertModuleKillSwitchEnabled(ProductModule.SEND);
  if (!env.FOUNDER_EMAIL) {
    logger.warn(
      "[Feedback]: FOUNDER_EMAIL not configured, not emailing feedback",
    );
    return;
  }

  const team = feedback.teamName ?? "Unknown team";
  const text = `New feedback received\n\nFrom: ${feedback.name ?? "Unknown"} (${feedback.email})\nUser ID: ${feedback.userId ?? "Unknown"}\nTeam: ${team} (ID: ${feedback.teamId ?? "Unknown"})\nFeedback ID: ${feedback.id}\n\nMessage:\n${feedback.message}`;

  await sendMail(
    env.FOUNDER_EMAIL,
    `Product feedback from ${team}`,
    text,
    toPlainHtml(text),
    feedback.email,
  );
}

/** The reply email was certainly not sent. Safe to send again. */
export class MailNotSentError extends Error {}

/** It's unknown whether the reply email went out, e.g. the connection dropped. */
export class MailUncertainError extends Error {}

/**
 * Emails a reply to feedback through the DZ23-operated SMTP boundary. The
 * deterministic message ID gives retries a stable identity; an SMTP failure
 * after connection remains conservatively classified as uncertain.
 */
export async function sendFeedbackReply(params: {
  to: string;
  subject: string;
  text: string;
  idempotencyKey: string;
}) {
  assertModuleKillSwitchEnabled(ProductModule.SEND);
  const from = env.FOUNDER_EMAIL ?? env.FROM_EMAIL;
  if (!from) {
    throw new MailNotSentError("Replies need FOUNDER_EMAIL or FROM_EMAIL");
  }

  try {
    const messageId = await sendOwnedSmtpEmail({
      to: [params.to],
      from,
      replyTo: [from],
      subject: params.subject,
      text: params.text,
      html: toPlainHtml(params.text),
      emailId: `feedback-${params.idempotencyKey.replace(/[^a-zA-Z0-9_-]/g, "-")}`,
    });
    return { emailId: messageId };
  } catch (error) {
    // The request may have reached the API before the connection failed.
    throw new MailUncertainError(
      error instanceof Error ? error.name : "Unknown",
    );
  }
}
