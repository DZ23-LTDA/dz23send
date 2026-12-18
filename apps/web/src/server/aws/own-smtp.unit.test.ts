import { Readable } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";

const createTransport = vi.fn();
const logger = { info: vi.fn(), error: vi.fn(), warn: vi.fn() };

vi.mock("~/env", () => ({
  env: {
    NODE_ENV: "production",
    DZ23_MAIL_TRANSPORT: "smtp",
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: 11025,
    // Exercise the runtime shape produced when SKIP_ENV_VALIDATION is enabled.
    SMTP_SECURE: "false",
    SMTP_IGNORE_TLS: "true",
    SMTP_USER: "usesend",
    SMTP_PASSWORD: undefined,
  },
}));

vi.mock("nodemailer", () => ({ default: { createTransport } }));
vi.mock("../logger/log", () => ({ logger }));

describe("sendRawEmail own SMTP transport", () => {
  beforeEach(() => {
    createTransport.mockReset();
    createTransport
      .mockReturnValueOnce({
        sendMail: vi.fn().mockResolvedValue({
          message: Readable.from([Buffer.from("From: sender@example.test\r\n\r\nbody")]),
        }),
      })
      .mockReturnValueOnce({
        sendMail: vi.fn().mockResolvedValue({ messageId: "<nodemailer-response@example.test>" }),
      });
  });

  it("accepts the MIME through the configured local SMTP boundary", async () => {
    const { sendOwnedSmtpEmail } = await import("~/server/mail/owned-smtp");
    const messageId = await sendOwnedSmtpEmail({
      from: "sender@example.test",
      to: ["recipient@example.test"],
      subject: "Local transport",
      text: "body",
      region: "local",
      emailId: "email-fixture-1",
      configurationSetName: "unused-in-smtp-mode",
    });

    expect(messageId).toBe("<email-fixture-1@dz23.local>");
    expect(createTransport).toHaveBeenNthCalledWith(2, expect.objectContaining({
      host: "127.0.0.1",
      port: 11025,
      secure: false,
    }));
    expect(createTransport.mock.results[1]?.value.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        envelope: {
          from: "sender@example.test",
          to: ["recipient@example.test"],
        },
      }),
    );
    expect(createTransport.mock.results[0]?.value.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ messageId: "<email-fixture-1@dz23.local>" }),
    );
    expect(logger.info).toHaveBeenCalledWith(
      { messageId: "<email-fixture-1@dz23.local>" },
      "Email accepted by DZ23 SMTP",
    );
  });

  it("writes RFC reply threading headers into the MIME sent to the MTA", async () => {
    const renderSendMail = vi.fn().mockResolvedValue({
      message: Readable.from([Buffer.from("From: sender@example.test\r\n\r\nbody")]),
    });
    const sendMail = vi.fn().mockResolvedValue({
      messageId: "<dz23-local-reply@example.test>",
    });
    createTransport
      .mockReset()
      .mockReturnValueOnce({ sendMail: renderSendMail })
      .mockReturnValueOnce({ sendMail });

    const { sendOwnedSmtpEmail } = await import("~/server/mail/owned-smtp");
    await sendOwnedSmtpEmail({
      from: "sender@example.test",
      to: ["recipient@example.test"],
      subject: "Re: Local transport",
      text: "reply",
      inReplyToMessageId: "<incoming-42@example.test>",
    });

    const renderedOptions = renderSendMail.mock.calls[0]?.[0];
    expect(renderedOptions?.headers).toMatchObject({
      "In-Reply-To": "<incoming-42@example.test>",
      References: "<incoming-42@example.test>",
    });
  });

  it("uses the durable per-attempt transport id in the RFC message", async () => {
    const renderSendMail = vi.fn().mockResolvedValue({
      message: Readable.from([Buffer.from("From: sender@example.test\r\n\r\nbody")]),
    });
    createTransport
      .mockReset()
      .mockReturnValueOnce({ sendMail: renderSendMail })
      .mockReturnValueOnce({
        sendMail: vi.fn().mockResolvedValue({ messageId: "<smtp-response@example.test>" }),
      });
    const { sendOwnedSmtpEmail } = await import("~/server/mail/owned-smtp");

    await sendOwnedSmtpEmail({
      from: "sender@example.test",
      to: ["recipient@example.test"],
      text: "body",
      emailId: "email-fixture-1",
      transportMessageId: "<email-fixture-1.2@dz23.local>",
    });

    expect(renderSendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        messageId: "<email-fixture-1.2@dz23.local>",
      }),
    );
  });

  it("submits an inbound raw message with a null envelope sender", async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: "<raw-forward@example.test>" });
    createTransport.mockReset().mockReturnValueOnce({ sendMail });

    const { sendOwnedSmtpRawEmail } = await import("~/server/mail/owned-smtp");
    await expect(sendOwnedSmtpRawEmail({
      raw: "From: original@example.test\r\nSubject: forwarded\r\n\r\nbody",
      envelopeFrom: "",
      to: ["destination@example.test"],
      emailId: "forward-message-1",
    })).resolves.toBe("<forward-message-1@dz23.local>");
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      raw: Buffer.from("From: original@example.test\r\nSubject: forwarded\r\n\r\nbody", "utf8"),
      envelope: { from: "", to: ["destination@example.test"] },
    }));
  });
});
