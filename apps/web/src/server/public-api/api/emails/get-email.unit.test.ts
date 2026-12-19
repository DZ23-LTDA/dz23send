import { describe, expect, it } from "vitest";
import { EmailStatus } from "@prisma/client";
import { serializePublicEmailEventData } from "./get-email";

describe("public email event serialization", () => {
  it("keeps only documented delivery metadata", () => {
    expect(
      serializePublicEmailEventData(EmailStatus.BOUNCED, {
        bounceType: "Permanent",
        bounceSubType: "NoEmail",
        diagnosticCode: "550 no such user",
        password: "must-not-leak",
        internalPath: "/srv/private",
      }),
    ).toEqual({
      bounceType: "Permanent",
      bounceSubType: "NoEmail",
      diagnosticCode: "550 no such user",
    });
  });

  it("does not expose arbitrary event payloads for statuses without a DTO", () => {
    expect(
      serializePublicEmailEventData(EmailStatus.FAILED, {
        error: "database password=must-not-leak",
        internalPath: "/srv/private",
        secret: "must-not-leak",
      }),
    ).toEqual({});
  });

  it("supports the documented nested provider shape without copying unknown keys", () => {
    expect(
      serializePublicEmailEventData(EmailStatus.CLICKED, {
        click: {
          ipAddress: "198.51.100.10",
          userAgent: "mailer-test",
          link: "https://example.test/notice",
          token: "must-not-leak",
        },
      }),
    ).toEqual({
      ipAddress: "198.51.100.10",
      userAgent: "mailer-test",
      link: "https://example.test/notice",
    });
  });
});
