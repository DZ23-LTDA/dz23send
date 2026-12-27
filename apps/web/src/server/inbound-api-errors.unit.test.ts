import { describe, expect, it } from "vitest";
import { mapMailboxInboundError } from "./inbound-api-errors";

describe("inbound API error boundaries", () => {
  it("allows the documented mailbox error codes", () => {
    expect(
      mapMailboxInboundError(new Error("INVALID_MAILBOX_DELIVERY")),
    ).toEqual({
      code: "INVALID_MAILBOX_DELIVERY",
      status: 400,
    });
    expect(
      mapMailboxInboundError(new Error("MAILBOX_MESSAGE_TOO_LARGE")),
    ).toEqual({
      code: "MAILBOX_MESSAGE_TOO_LARGE",
      status: 400,
    });
  });

  it("does not reflect an internal error that merely starts with INVALID_", () => {
    const mapped = mapMailboxInboundError(
      new Error("INVALID_MAILBOX_DELIVERY password=super-secret token=abc123"),
    );

    expect(mapped).toEqual({
      code: "MAILBOX_DELIVERY_FAILED",
      status: 502,
    });
    expect(JSON.stringify(mapped)).not.toContain("super-secret");
    expect(JSON.stringify(mapped)).not.toContain("abc123");
  });
});
