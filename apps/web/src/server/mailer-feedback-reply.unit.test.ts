import { beforeEach, describe, expect, it, vi } from "vitest";

const { sendOwnedSmtpEmail } = vi.hoisted(() => ({
  sendOwnedSmtpEmail: vi.fn(),
}));

vi.mock("~/env", () => ({
  env: {
    FOUNDER_EMAIL: "founder@dz23.example",
    FROM_EMAIL: "noreply@dz23.example",
    NODE_ENV: "test",
  },
}));
vi.mock("~/server/db", () => ({ db: {} }));
vi.mock("~/server/service/domain-service", () => ({ getDomains: vi.fn() }));
vi.mock("~/server/service/email-service", () => ({ sendEmail: vi.fn() }));
vi.mock("~/server/mail/owned-smtp", () => ({ sendOwnedSmtpEmail }));
vi.mock("~/server/logger/log", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("~/server/email-templates", () => ({
  renderOtpEmail: vi.fn(),
  renderTeamInviteEmail: vi.fn(),
}));

import { MailUncertainError, sendFeedbackReply } from "~/server/mailer";

const params = {
  to: "a@acme.com",
  subject: "Re: your feedback to DZ23",
  text: "Thanks!",
  idempotencyKey: "feedback-reply:rep_1",
};

describe("sendFeedbackReply through DZ23 SMTP", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sendOwnedSmtpEmail.mockImplementation(async (message) =>
      `<${message.emailId}@dz23.local>`,
    );
  });

  it("uses the configured founder address and deterministic message identity", async () => {
    await expect(sendFeedbackReply(params)).resolves.toEqual({
      emailId: "<feedback-feedback-reply-rep_1@dz23.local>",
    });
    expect(sendOwnedSmtpEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: ["a@acme.com"],
        from: "founder@dz23.example",
        replyTo: ["founder@dz23.example"],
        emailId: "feedback-feedback-reply-rep_1",
      }),
    );
  });

  it("rejects before SMTP when no sender is configured", async () => {
    vi.resetModules();
    vi.doMock("~/env", () => ({
      env: { NODE_ENV: "test", FOUNDER_EMAIL: undefined, FROM_EMAIL: undefined },
    }));
    const {
      sendFeedbackReply: sendWithoutFrom,
      MailNotSentError: DynamicMailNotSentError,
    } = await import("~/server/mailer");
    await expect(sendWithoutFrom(params)).rejects.toBeInstanceOf(
      DynamicMailNotSentError,
    );
  });

  it("treats an SMTP failure as uncertain", async () => {
    sendOwnedSmtpEmail.mockRejectedValueOnce(new Error("connection dropped"));
    await expect(sendFeedbackReply(params)).rejects.toBeInstanceOf(
      MailUncertainError,
    );
  });
});
