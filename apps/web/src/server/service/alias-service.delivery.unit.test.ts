import { beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.fn();
const destinationVerificationCreate = vi.fn();
const sendOwnedSmtpEmail = vi.fn();

vi.mock("~/server/db", () => ({
  db: {
    $transaction: async (callback: (tx: unknown) => unknown) =>
      callback({ forwardingDestination: { create }, destinationVerification: { create: destinationVerificationCreate } }),
  },
}));
vi.mock("~/server/crypto", () => ({ createSecureHash: vi.fn().mockResolvedValue("hash") }));
vi.mock("~/server/mail/owned-smtp", () => ({ sendOwnedSmtpEmail }));
vi.mock("~/env", () => ({
  env: {
    NODE_ENV: "production",
    FROM_EMAIL: "no-reply@dz23.example",
  },
}));

describe("forwarding destination verification delivery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    create.mockResolvedValue({
      id: "cm123456789012345678901234",
      email: "destination@example.test",
      verifiedAt: null,
      createdAt: new Date("2026-12-13T12:00:00.000Z"),
    });
  });

  it("sends the token through the owned SMTP adapter and does not return it in production", async () => {
    const { createForwardingDestination } = await import("./alias-service");

    const result = await createForwardingDestination(7, "Destination@Example.Test");

    expect(result).toEqual({
      destination: expect.objectContaining({ email: "destination@example.test" }),
      verificationToken: undefined,
    });
    expect(sendOwnedSmtpEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: ["destination@example.test"],
      from: "no-reply@dz23.example",
      subject: "Confirme seu destino de encaminhamento DZ23",
    }));
    const message = sendOwnedSmtpEmail.mock.calls[0]?.[0] as { text: string; html: string };
    expect(message.text).toContain("Confirme este endereço");
    expect(message.text).toMatch(/[a-f0-9]{48}/);
    expect(message.html).toContain("<code>");
  });

  it("fails closed in production when the sender address is absent", async () => {
    const { env } = await import("~/env");
    (env as { FROM_EMAIL?: string }).FROM_EMAIL = undefined;
    const { createForwardingDestination } = await import("./alias-service");

    await expect(createForwardingDestination(7, "destination@example.test")).rejects.toThrow(
      "DZ23_FROM_EMAIL_REQUIRED",
    );
    expect(sendOwnedSmtpEmail).not.toHaveBeenCalled();
  });
});
