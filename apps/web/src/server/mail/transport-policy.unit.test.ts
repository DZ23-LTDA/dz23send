import { describe, expect, it } from "vitest";
import { isOwnedSmtpProduction } from "./transport-policy";

describe("owned SMTP transport policy", () => {
  it("disables legacy SES/SNS controls in production", () => {
    expect(
      isOwnedSmtpProduction({
        NODE_ENV: "production",
        DZ23_MAIL_TRANSPORT: "smtp",
      }),
    ).toBe(true);
  });

  it("keeps legacy compatibility available outside owned production", () => {
    expect(
      isOwnedSmtpProduction({ NODE_ENV: "test", DZ23_MAIL_TRANSPORT: "smtp" }),
    ).toBe(false);
    expect(
      isOwnedSmtpProduction({
        NODE_ENV: "production",
        DZ23_MAIL_TRANSPORT: "ses",
      }),
    ).toBe(false);
  });
});
