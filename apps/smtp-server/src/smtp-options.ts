import { SMTPServerOptions, SMTPServerSession } from "smtp-server";
import { Readable } from "stream";
import { simpleParser } from "mailparser";
import { extractForwardedHeaders } from "./email-headers";
import { resolveRecipients } from "./recipients";
import { sendEmailToDz23Api } from "./relay";

export interface SmtpServerConfig {
  authUsername: string;
  baseUrl: string;
  /** AUTH is permitted only on authenticated submission listeners (587/465). */
  allowAuth: boolean;
  /** Validates tenant-scoped credentials at the control plane. */
  verifyCredentials?: (username: string, password: string) => Promise<string | null>;
  key?: Buffer;
  cert?: Buffer;
}

export function createSmtpServerOptions(
  config: SmtpServerConfig,
): SMTPServerOptions {
  const authOptions: Pick<SMTPServerOptions, "onAuth"> = config.allowAuth
    ? {
        onAuth(auth, session: any, callback: (error?: Error, user?: any) => void) {
          if (!session.secure) {
            callback(new Error("SMTP authentication requires TLS"));
            return;
          }
          if (!auth.password) {
            callback(new Error("Invalid username or password"));
            return;
          }
          if (config.verifyCredentials) {
            config.verifyCredentials(auth.username, auth.password)
              .then((token) => {
                if (token) callback(undefined, { user: token });
                else callback(new Error("Invalid username or password"));
              })
              .catch(() => callback(new Error("SMTP authentication unavailable")));
            return;
          }
          if (auth.username === config.authUsername) {
            callback(undefined, { user: auth.password });
            return;
          }
          callback(new Error("Invalid username or password"));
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
