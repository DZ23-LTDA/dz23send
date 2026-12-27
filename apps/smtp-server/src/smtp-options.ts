import { SMTPServerOptions, SMTPServerSession } from "smtp-server";
import { Readable } from "stream";
import { simpleParser } from "mailparser";
import { extractForwardedHeaders } from "./email-headers";
import { resolveRecipients } from "./recipients";
import { sendEmailToDz23Api } from "./relay";
import { SmtpAuthFailureLimiter } from "./auth-failure-limiter";

export interface SmtpServerConfig {
  authUsername: string;
  baseUrl: string;
  /** AUTH is permitted only on authenticated submission listeners (587/465). */
  allowAuth: boolean;
  /** Validates tenant-scoped credentials at the control plane. */
  verifyCredentials?: (
    username: string,
    password: string,
    source: string,
  ) => Promise<string | null>;
  authFailureLimiter?: SmtpAuthFailureLimiter;
  key?: Buffer;
  cert?: Buffer;
}

/**
 * Canonicalizes the dimensions used by the local SMTP brute-force limiter.
 * SMTP clients may vary casing or add surrounding whitespace; those variants
 * must not create separate buckets for the same source and credential.
 */
export function smtpAuthLimiterKey(source: string, username: string): string {
  return `${source.trim().toLowerCase()}:${username.trim().toLowerCase()}`;
}

export function createSmtpServerOptions(
  config: SmtpServerConfig,
): SMTPServerOptions {
  if (config.allowAuth && !config.verifyCredentials) {
    throw new Error(
      "SMTP AUTH requires a tenant-scoped credential verifier; static authentication is disabled",
    );
  }
  const verifyCredentials = config.verifyCredentials;
  const authFailureLimiter =
    config.authFailureLimiter ?? new SmtpAuthFailureLimiter();
  const authOptions: Pick<SMTPServerOptions, "onAuth"> = config.allowAuth
    ? {
        onAuth(
          auth,
          session: any,
          callback: (error?: Error, user?: any) => void,
        ) {
          if (!session.secure) {
            callback(new Error("SMTP authentication requires TLS"));
            return;
          }
          if (!auth.password) {
            callback(new Error("Invalid username or password"));
            return;
          }
          const password = auth.password;
          const source =
            typeof session.remoteAddress === "string"
              ? session.remoteAddress
              : "unknown";
          const username = auth.username ?? "";
          const key = smtpAuthLimiterKey(source, username);
          void authFailureLimiter
            .beforeAttempt(key)
            .then((allowed) => {
              if (!allowed) {
                callback(new Error("Too many authentication attempts"));
                return;
              }

              const rejectInvalid = () => {
                authFailureLimiter.recordFailure(key);
                callback(new Error("Invalid username or password"));
              };

              verifyCredentials!(username, password, source)
                .then((token) => {
                  if (token) {
                    authFailureLimiter.recordSuccess(key);
                    callback(undefined, { user: token });
                  } else {
                    rejectInvalid();
                  }
                })
                .catch(() =>
                  callback(new Error("SMTP authentication unavailable")),
                );
            })
            .catch(() =>
              callback(new Error("SMTP authentication unavailable")),
            );
          return;
        },
      }
    : {};

  return {
    secure: false,
    ...(config.allowAuth ? {} : { disabledCommands: ["AUTH"] }),
    key: config.key,
    cert: config.cert,
    onData(
      stream: Readable,
      session: SMTPServerSession,
      callback: (error?: Error) => void,
    ) {
      simpleParser(stream, (err, parsed) => {
        if (err) {
          console.error("Failed to parse email data");
          return callback(err);
        }

        if (!session.user) {
          return callback(new Error("No API key found in session"));
        }

        const forwardedHeaders = extractForwardedHeaders(parsed.headerLines);
        const { to, cc, bcc } = resolveRecipients(
          parsed,
          session.envelope.rcptTo.map((recipient) => recipient.address),
        );

        const emailObject = {
          to,
          from: Array.isArray(parsed.from)
            ? parsed.from.map((addr) => addr.text).join(", ")
            : parsed.from?.text,
          subject: parsed.subject,
          text: parsed.text,
          html: parsed.html,
          replyTo: parsed.replyTo?.text,
          cc,
          bcc,
          headers: forwardedHeaders,
          attachments:
            parsed.attachments.length > 0
              ? parsed.attachments.map((attachment, index) => ({
                  filename: attachment.filename || `attachment-${index + 1}`,
                  content: attachment.content.toString("base64"),
                }))
              : undefined,
        };

        sendEmailToDz23Api(
          emailObject,
          session.user,
          config.baseUrl,
          session.envelope.rcptTo.length,
        ).then(() => callback(), callback);
      });
    },
    ...authOptions,
    size: 10485760,
  };
}
