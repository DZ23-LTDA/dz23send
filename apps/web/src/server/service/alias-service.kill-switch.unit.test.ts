import { describe, expect, it, vi } from "vitest";

const { create, sendOwnedSmtpEmail } = vi.hoisted(() => ({
  create: vi.fn(),
  destinationVerificationCreate: vi.fn(),
  sendOwnedSmtpEmail: vi.fn(),
}));

vi.mock("~/env", () => ({
  env: {
    NODE_ENV: "production",
    FROM_EMAIL: "hello@example.com",
    DZ23_MODULE_FORWARD_ENABLED: false,
  },
}));
vi.mock("~/server/db", () => ({
  db: {
    $transaction: async (callback: (tx: unknown) => unknown) =>
      callback({
        forwardingDestination: { create },
        destinationVerification: { create: vi.fn() },
      }),
  },
}));
vi.mock("~/server/mail/owned-smtp", () => ({ sendOwnedSmtpEmail }));

import { createForwardingDestination } from "./alias-service";

describe("forwarding kill switch", () => {
  it("fails closed before creating or verifying a destination", async () => {
    await expect(
      createForwardingDestination(7, "destination@example.com"),
    ).rejects.toThrow("DZ23_MODULE_FORWARD_DISABLED");
    expect(create).not.toHaveBeenCalled();
    expect(sendOwnedSmtpEmail).not.toHaveBeenCalled();
  });
});
