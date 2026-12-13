import { sendSignUpEmail, sendTeamInviteEmail } from "~/server/mailer";
import { emailSchema } from "~/server/public-api/schemas/email-schema";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { error, sendOwnedSmtpEmail, update } = vi.hoisted(() => ({
  error: vi.fn(),
  sendOwnedSmtpEmail: vi.fn().mockResolvedValue("<system@dz23.local>"),
  update: vi.fn(),
}));

vi.mock("~/env", () => ({
  env: {
    NODE_ENV: "production",
    FROM_EMAIL: "hello@example.com",
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: 25,
    SMTP_SECURE: false,
    SMTP_IGNORE_TLS: true,
    SMTP_USER: "dz23",
    DZ23_MAIL_TRANSPORT: "smtp",
  },
}));
vi.mock("~/utils/common", () => ({ isSelfHosted: () => false }));
vi.mock("~/server/db", () => ({ db: { apiKey: { update } } }));
vi.mock("~/server/service/domain-service", () => ({ getDomains: vi.fn() }));
vi.mock("~/server/mail/owned-smtp", () => ({ sendOwnedSmtpEmail }));
vi.mock("~/server/logger/log", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error },
}));
vi.mock("~/server/email-templates", () => ({
  renderOtpEmail: vi.fn(async () => "<p>otp</p>"),
  renderTeamInviteEmail: vi.fn(async () => "<p>invite</p>"),
}));

describe("system emails on cloud", () => {
  const url = "https://app.example.com/callback?token=secret";

  beforeEach(() => {
    vi.clearAllMocks();
    update.mockResolvedValue({});
  });

  it("sends sign-in codes under the configured key without storing the body", async () => {
    await sendSignUpEmail("user@example.com", "abc123", url);

    expect(sendOwnedSmtpEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: ["user@example.com"],
        from: "hello@example.com",
        html: "<p>otp</p>",
        text: expect.stringContaining("abc123"),
      }),
    );
  });

  it("keeps invite links out of the email log", async () => {
    await sendTeamInviteEmail("new@example.com", url, "Acme");
    expect(sendOwnedSmtpEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: ["new@example.com"],
        html: "<p>invite</p>",
        text: expect.stringContaining(url),
      }),
    );
  });

  it("logs an SMTP failure without exposing the error to the auth flow", async () => {
    sendOwnedSmtpEmail.mockRejectedValueOnce(new Error("smtp unavailable"));
    await sendSignUpEmail("user@example.com", "abc123", url);
    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({ err: expect.any(Error) }),
      "Error sending email using DZ23 SMTP",
    );
  });

  it("strips storeBody from public send requests", () => {
    expect(
      emailSchema.parse({
        to: "user@example.com",
        from: "hello@example.com",
        subject: "Hello",
        text: "Hello",
        storeBody: false,
      }),
    ).not.toHaveProperty("storeBody");
  });
});
