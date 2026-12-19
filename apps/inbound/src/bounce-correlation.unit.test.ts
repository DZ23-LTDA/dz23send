import { describe, expect, it } from "vitest";
import {
  correlateForwardingBounce,
  splitForwardingCorrelation,
} from "./bounce-correlation.js";
import { mintSrsAddress, type SrsSecret } from "./srs.js";

const secret: SrsSecret = {
  id: "current",
  value: "local-test-secret-0123456789",
};

function dsn(recipient: string, overrides = "") {
  return [
    "From: <>",
    "Auto-Submitted: auto-generated",
    "Content-Type: message/delivery-status",
    "",
    "Reporting-MTA: dns; mx.example.test",
    `Final-Recipient: rfc822; ${recipient}`,
    overrides,
  ]
    .filter(Boolean)
    .join("\r\n");
}

describe("forwarding bounce correlation", () => {
  it("splits the opaque durable forwarding key", () => {
    expect(splitForwardingCorrelation("message-42:destination-a")).toEqual({
      messageId: "message-42",
      destinationId: "destination-a",
    });
    expect(() => splitForwardingCorrelation("message-42")).toThrow(
      "INVALID_FORWARDING_CORRELATION",
    );
    expect(() =>
      splitForwardingCorrelation("message-42:destination/a"),
    ).toThrow("INVALID_FORWARDING_CORRELATION");
  });

  it("extracts only a signed SRS correlation token", () => {
    const address = mintSrsAddress({
      originalSender: "sender@example.test",
      tenantId: 7,
      forwardingDomain: "forward.example.test",
      secrets: [secret],
      correlationId: "inbound-message-42",
      now: 1_000,
    });

    expect(
      correlateForwardingBounce({
        raw: dsn(address),
        mailFrom: "",
        tenantId: 7,
        forwardingDomain: "forward.example.test",
        secrets: [secret],
        now: 1_001,
      }),
    ).toMatchObject({
      tenantId: 7,
      originalSender: "sender@example.test",
      correlationId: "inbound-message-42",
      finalRecipient: address,
    });
  });

  it("rejects forged, uncorrelated and non-DSN input", () => {
    const legacy = mintSrsAddress({
      originalSender: "sender@example.test",
      tenantId: 7,
      forwardingDomain: "forward.example.test",
      secrets: [secret],
      now: 1_000,
    });
    expect(() =>
      correlateForwardingBounce({
        raw: dsn(legacy),
        mailFrom: "",
        tenantId: 7,
        forwardingDomain: "forward.example.test",
        secrets: [secret],
        now: 1_001,
      }),
    ).toThrow("UNCORRELATED_BOUNCE");
    expect(() =>
      correlateForwardingBounce({
        raw: dsn("SRS0=7=1000=current=invalid=YWJj@forward.example.test"),
        mailFrom: "forged@example.test",
        tenantId: 7,
        forwardingDomain: "forward.example.test",
        secrets: [secret],
        now: 1_001,
      }),
    ).toThrow("INVALID_BOUNCE_ENVELOPE");
    expect(() =>
      correlateForwardingBounce({
        raw: "Content-Type: text/plain\r\n\r\nnot a DSN",
        mailFrom: "",
        tenantId: 7,
        forwardingDomain: "forward.example.test",
        secrets: [secret],
      }),
    ).toThrow("INVALID_BOUNCE_CONTENT_TYPE");
  });
});
