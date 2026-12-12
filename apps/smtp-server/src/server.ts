import { SMTPServer, SMTPServerOptions, SMTPServerSession } from "smtp-server";
import { Readable } from "stream";
import dotenv from "dotenv";
import { simpleParser } from "mailparser";
import { readFileSync } from "fs";
import { extractForwardedHeaders } from "./email-headers";
import { resolveRecipients } from "./recipients";
import { TlsReloader, parseReloadInterval } from "./tls-reloader";

dotenv.config();

const AUTH_USERNAME = process.env.SMTP_AUTH_USERNAME ?? "usesend";
const BASE_URL =
  process.env.USESEND_BASE_URL ??
  process.env.UNSEND_BASE_URL ??
  "https://app.usesend.com";
const SSL_KEY_PATH =
  process.env.USESEND_API_KEY_PATH ?? process.env.UNSEND_API_KEY_PATH;
const SSL_CERT_PATH =
  process.env.USESEND_API_CERT_PATH ?? process.env.UNSEND_API_CERT_PATH;

async function sendEmailToUseSend(emailData: any, apiKey: string) {
  try {
    const apiEndpoint = "/api/v1/emails";
    const url = new URL(apiEndpoint, BASE_URL);

    const response = await fetch(url.href, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(emailData),
    });

    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Provider API rejected SMTP submission (${response.status})`);
    }

    await response.body?.cancel();
  } catch (error) {
    if (error instanceof Error) {
      throw new Error(`Failed to send email: ${error.message}`);
    } else {
      throw new Error("Failed to send email: Unexpected error occurred");
    }
  }
}

function loadCertificates(): { key?: Buffer; cert?: Buffer } {
  return {
    key: SSL_KEY_PATH ? readFileSync(SSL_KEY_PATH) : undefined,
    cert: SSL_CERT_PATH ? readFileSync(SSL_CERT_PATH) : undefined,
  };
}

const initialCerts = loadCertificates();

const serverOptions: SMTPServerOptions = {
  secure: false,
  key: initialCerts.key,
  cert: initialCerts.cert,
  onData(
    stream: Readable,
    session: SMTPServerSession,
    callback: (error?: Error) => void,
  ) {
    simpleParser(stream, (err, parsed) => {
      if (err) {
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

      sendEmailToUseSend(emailObject, session.user)
        .then(() => callback())
        .then(() => undefined)
        .catch((error) => {
          callback(error);
        });
    });
  },
  onAuth(auth, session: any, callback: (error?: Error, user?: any) => void) {
    if (!session.secure) {
      callback(new Error("SMTP authentication requires TLS"));
      return;
    }
    if (auth.username === AUTH_USERNAME && auth.password) {
      callback(undefined, { user: auth.password });
    } else {
      callback(new Error("Invalid username or password"));
    }
  },
  size: 10485760,
};

function startServers() {
  const servers: SMTPServer[] = [];
  let tlsReloader: TlsReloader | undefined;

  if (SSL_KEY_PATH && SSL_CERT_PATH) {
    // Implicit SSL/TLS for ports 465 and 2465
    [465, 2465].forEach((port) => {
      const server = new SMTPServer({ ...serverOptions, secure: true });

      server.listen(port, () => {
      });


      servers.push(server);
    });
  }

  // STARTTLS for ports 25, 587, and 2587
  [25, 587, 2587].forEach((port) => {
    const server = new SMTPServer(serverOptions);

    server.listen(port, () => {
    });


    servers.push(server);
  });

  if (
    SSL_KEY_PATH &&
    SSL_CERT_PATH &&
    initialCerts.key &&
    initialCerts.cert
  ) {
    // Poll instead of fs.watch: certbot swaps symlinks on renewal, which
    // inotify does not see. updateSecureContext() rebuilds the context used by
    // both implicit TLS and STARTTLS upgrades, so new connections pick it up.
    tlsReloader = new TlsReloader({
      keyPath: SSL_KEY_PATH,
      certPath: SSL_CERT_PATH,
      initial: { key: initialCerts.key, cert: initialCerts.cert },
      servers,
      intervalMs: parseReloadInterval(process.env.TLS_RELOAD_INTERVAL_MS),
    });
    tlsReloader.start();
  }
  return { servers, tlsReloader };
}

const { servers, tlsReloader } = startServers();

function shutdown() {
  tlsReloader?.stop();
  servers.forEach((s) => s.close());
  process.exit(0);
}

["SIGINT", "SIGTERM", "SIGQUIT"].forEach((signal) => {
  process.on(signal, shutdown);
});
