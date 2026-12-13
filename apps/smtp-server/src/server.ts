import { SMTPServer } from "smtp-server";
import dotenv from "dotenv";
import { readFileSync } from "fs";
import { createSmtpServerOptions } from "./smtp-options";
import { TlsReloader, parseReloadInterval } from "./tls-reloader";

dotenv.config();

const AUTH_USERNAME = process.env.SMTP_AUTH_USERNAME ?? "dz23";
const BASE_URL =
  process.env.DZ23_BASE_URL ??
  process.env.USESEND_BASE_URL ??
  process.env.UNSEND_BASE_URL ??
  "http://localhost:3000";
const SSL_KEY_PATH =
  process.env.DZ23_API_KEY_PATH ??
  process.env.USESEND_API_KEY_PATH ?? process.env.UNSEND_API_KEY_PATH;
const SSL_CERT_PATH =
  process.env.DZ23_API_CERT_PATH ??
  process.env.USESEND_API_CERT_PATH ?? process.env.UNSEND_API_CERT_PATH;

function loadCertificates(): { key?: Buffer; cert?: Buffer } {
  return {
    key: SSL_KEY_PATH ? readFileSync(SSL_KEY_PATH) : undefined,
    cert: SSL_CERT_PATH ? readFileSync(SSL_CERT_PATH) : undefined,
  };
}

const initialCerts = loadCertificates();

const submissionOptions = createSmtpServerOptions({
  authUsername: AUTH_USERNAME,
  baseUrl: BASE_URL,
  allowAuth: true,
  key: initialCerts.key,
  cert: initialCerts.cert,
});

const mxOptions = createSmtpServerOptions({
  authUsername: AUTH_USERNAME,
  baseUrl: BASE_URL,
  allowAuth: false,
  key: initialCerts.key,
  cert: initialCerts.cert,
});

function startServers() {
  const servers: SMTPServer[] = [];
  let tlsReloader: TlsReloader | undefined;

  if (SSL_KEY_PATH && SSL_CERT_PATH) {
    // Implicit SSL/TLS for ports 465 and 2465
    [465, 2465].forEach((port) => {
      const server = new SMTPServer({ ...submissionOptions, secure: true });

      server.listen(port, () => {
      });


      servers.push(server);
    });
  }

  // MX ingress has no AUTH; authenticated submission is separate on 587/2587.
  [25].forEach((port) => {
    const server = new SMTPServer(mxOptions);

    server.listen(port, () => {
    });

    servers.push(server);
  });

  [587, 2587].forEach((port) => {
    const server = new SMTPServer(submissionOptions);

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
