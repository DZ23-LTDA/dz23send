import nodemailer from "nodemailer";

const host = process.env.SMTP_HOST ?? "127.0.0.1";
const port = Number(process.env.SMTP_PORT ?? "11025");
const secure = process.env.SMTP_SECURE === "true";
const ignoreTLS = process.env.SMTP_IGNORE_TLS === "true";
const from = process.env.SMTP_PROBE_FROM ?? "dz23-probe@example.test";
const to = process.env.SMTP_PROBE_TO ?? "root@localhost";

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error(`Invalid SMTP_PORT: ${process.env.SMTP_PORT ?? ""}`);
}

const transport = nodemailer.createTransport({
  host,
  port,
  secure,
  ignoreTLS,
  tls: { rejectUnauthorized: false },
});

const result = await transport.sendMail({
  from,
  to,
  subject: "DZ23 own SMTP probe",
  text: "Synthetic local protocol probe. No production data.",
});

console.log(
  JSON.stringify({
    messageId: result.messageId,
    accepted: result.accepted,
    rejected: result.rejected,
  }),
);
