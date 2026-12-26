import { beforeEach, describe, expect, it, vi } from "vitest";

const { info } = vi.hoisted(() => ({ info: vi.fn() }));

vi.mock("~/env", () => ({ env: { NODE_ENV: "development" } }));
vi.mock("~/utils/common", () => ({ isSelfHosted: () => false }));
vi.mock("~/server/db", () => ({ db: {} }));
vi.mock("~/server/service/domain-service", () => ({ getDomains: vi.fn() }));
vi.mock("~/server/service/email-service", () => ({ sendEmail: vi.fn() }));
vi.mock("~/server/mail/owned-smtp", () => ({ sendOwnedSmtpEmail: vi.fn() }));
vi.mock("~/server/logger/log", () => ({
  logger: { info, warn: vi.fn(), error: vi.fn() },
}));
vi.mock("~/server/email-templates", () => ({
  renderOtpEmail: vi.fn(),
  renderTeamInviteEmail: vi.fn(),
}));
vi.mock("@prisma/client", () => ({ ProductModule: { SEND: "SEND" } }));
vi.mock("./billing/module-entitlements", () => ({
  assertModuleKillSwitchEnabled: vi.fn(),
}));

import { sendSignUpEmail, sendTeamInviteEmail } from "./mailer";

describe("development mail logging", () => {
  beforeEach(() => vi.clearAllMocks());

  it("does not log magic-link credentials or recipient PII", async () => {
    const url = "https://app.example.com/callback?token=magic-secret";

    await sendSignUpEmail("person@example.com", "otp-secret", url);

    expect(info).toHaveBeenCalledWith(
      { host: "app.example.com", mailType: "sign_in" },
      "Sending sign in email",
    );
    expect(JSON.stringify(info.mock.calls)).not.toContain("magic-secret");
    expect(JSON.stringify(info.mock.calls)).not.toContain("otp-secret");
    expect(JSON.stringify(info.mock.calls)).not.toContain("person@example.com");
  });

  it("does not log invitation bearer links or recipient/team data", async () => {
    const url = "https://app.example.com/join-team?inviteId=invite-secret";

    await sendTeamInviteEmail("invitee@example.com", url, "Confidential Team");

    expect(info).toHaveBeenCalledWith(
      { host: "app.example.com", mailType: "team_invite" },
      "Sending team invite email",
    );
    expect(JSON.stringify(info.mock.calls)).not.toContain("invite-secret");
    expect(JSON.stringify(info.mock.calls)).not.toContain("invitee@example.com");
    expect(JSON.stringify(info.mock.calls)).not.toContain("Confidential Team");
  });
});
