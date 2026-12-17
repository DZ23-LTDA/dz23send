import { beforeEach, describe, expect, it, vi } from "vitest";

const { sendOwnedSmtpEmail } = vi.hoisted(() => ({
  sendOwnedSmtpEmail: vi.fn(),
}));

vi.mock("~/env", () => ({
  env: {
    NODE_ENV: "production",
    FROM_EMAIL: "hello@example.com",
    DZ23_MODULE_SEND_ENABLED: false,
  },
}));
vi.mock("~/utils/common", () => ({ isSelfHosted: () => false }));
vi.mock("~/server/db", () => ({ db: {} }));
vi.mock("~/server/service/domain-service", () => ({ getDomains: vi.fn() }));
vi.mock("~/server/service/email-service", () => ({ sendEmail: vi.fn() }));
vi.mock("~/server/mail/owned-smtp", () => ({ sendOwnedSmtpEmail }));
vi.mock("~/server/logger/log", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("~/server/email-templates", () => ({
  renderOtpEmail: vi.fn(async () => "<p>otp</p>"),
  renderTeamInviteEmail: vi.fn(async () => "<p>invite</p>"),
}));

import { sendMail, sendSignUpEmail } from "~/server/mailer";

describe("system-mail SEND kill switch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("fails closed before a direct SMTP submission", async () => {
    await expect(
      sendMail("user@example.com", "Subject", "text", "<p>text</p>"),
    ).rejects.toThrow("DZ23_MODULE_SEND_DISABLED");
    expect(sendOwnedSmtpEmail).not.toHaveBeenCalled();
  });

  it("does not send sign-in mail while SEND is disabled", async () => {
    await expect(
      sendSignUpEmail(
        "user@example.com",
        "abc123",
        "https://app.example.com/callback?token=abc123",
      ),
    ).rejects.toThrow("DZ23_MODULE_SEND_DISABLED");
    expect(sendOwnedSmtpEmail).not.toHaveBeenCalled();
  });
});
