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
    SMTP_SECURE: false,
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
        sendMail: vi.fn().mockResolvedValue({ messageId: "<dz23-local-1@example.test>" }),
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
      configurationSetName: "unused-in-smtp-mode",
    });

    expect(messageId).toBe("<dz23-local-1@example.test>");
    expect(createTransport).toHaveBeenNthCalledWith(2, expect.objectContaining({
      host: "127.0.0.1",
      port: 11025,
      secure: false,
    }));
    expect(logger.info).toHaveBeenCalledWith(
      { messageId: "<dz23-local-1@example.test>" },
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
});
