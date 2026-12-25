import { createServer } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";

const destinationCreate = vi.hoisted(() => vi.fn());
const destinationVerificationCreate = vi.hoisted(() => vi.fn());

vi.mock("~/server/db", () => ({
  db: {
    $transaction: async (callback: (tx: unknown) => unknown) =>
      callback({
        forwardingDestination: { create: destinationCreate },
        destinationVerification: { create: destinationVerificationCreate },
      }),
  },
}));
vi.mock("~/server/crypto", () => ({
  createSecureHash: vi.fn().mockResolvedValue("hash-only-fixture"),
  verifySecureHash: vi.fn(),
}));

const servers: ReturnType<typeof createServer>[] = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          if (!server.listening) {
            resolve();
            return;
          }
          server.close(() => resolve());
        }),
    ),
  );
});

describe("forwarding verification delivery over owned SMTP", () => {
  it("creates the destination and delivers its token as MIME through the MTA", async () => {
    let message = "";
    let receivingData = false;
    const server = createServer((socket) => {
      let commandBuffer = "";
      socket.write("220 dz23-forwarding-fixture ESMTP\r\n");
      socket.on("data", (chunk) => {
        const text = chunk.toString("utf8");
        if (receivingData) {
          message += text;
          if (/\r?\n\.\r?\n/.test(message)) {
            receivingData = false;
            socket.write("250 2.0.0 queued\r\n");
          }
          return;
        }

        commandBuffer += text;
        const lines = commandBuffer.split("\r\n");
        commandBuffer = lines.pop() ?? "";
        for (const line of lines) {
          const command = line.toUpperCase();
          if (command.startsWith("EHLO") || command.startsWith("HELO")) {
            socket.write("250-dz23-forwarding-fixture\r\n250 8BITMIME\r\n");
          } else if (command.startsWith("MAIL FROM") || command.startsWith("RCPT TO")) {
            socket.write("250 2.1.0 accepted\r\n");
          } else if (command === "DATA") {
            receivingData = true;
            socket.write("354 3.0.0 send message\r\n");
          } else if (command === "QUIT") {
            socket.end("221 2.0.0 closing\r\n");
          } else if (command === "RSET" || command === "NOOP") {
            socket.write("250 2.0.0 ok\r\n");
          }
        }
      });
    });
    servers.push(server);

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("SMTP fixture did not expose a TCP port");
    }

    destinationCreate.mockResolvedValue({
      id: "cm123456789012345678901234",
      email: "destination@example.test",
      verifiedAt: null,
      createdAt: new Date("2026-12-13T12:00:00.000Z"),
    });
    const previous = {
      DZ23_MAIL_TRANSPORT: process.env.DZ23_MAIL_TRANSPORT,
      FROM_EMAIL: process.env.FROM_EMAIL,
      SMTP_HOST: process.env.SMTP_HOST,
      SMTP_PORT: process.env.SMTP_PORT,
      SMTP_SECURE: process.env.SMTP_SECURE,
      SMTP_IGNORE_TLS: process.env.SMTP_IGNORE_TLS,
    };
    Object.assign(process.env, {
      DZ23_MAIL_TRANSPORT: "smtp",
      FROM_EMAIL: "no-reply@dz23.example",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: String(address.port),
      SMTP_SECURE: "false",
      SMTP_IGNORE_TLS: "true",
    });

    try {
      vi.resetModules();
      const { createForwardingDestination } = await import("./alias-service");
      const result = await createForwardingDestination(42, "Destination@Example.Test");

      expect(result.verificationToken).toBeTruthy();
      expect(result.destination.email).toBe("destination@example.test");
      expect(destinationCreate).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          teamId: 42,
          email: "destination@example.test",
          verificationTokenHash: "hash-only-fixture",
        }),
      }));
      expect(message).toContain("To: destination@example.test");
      expect(message).toContain("Subject: Confirme seu destino de encaminhamento DZ23");
      expect(message.replace(/=\r?\n/g, "")).toContain(result.verificationToken);
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  }, 15_000);
});
