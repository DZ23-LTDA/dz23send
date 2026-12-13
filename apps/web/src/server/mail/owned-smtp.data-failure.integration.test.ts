import { createServer } from "node:net";
import { afterEach, describe, expect, it } from "vitest";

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

describe("owned SMTP DATA failure", () => {
  it("rejects when the MTA closes the connection during DATA", async () => {
    const server = createServer((socket) => {
      let commandBuffer = "";
      let receivingData = false;

      socket.write("220 dz23-data-fixture ESMTP\r\n");
      socket.on("data", (chunk) => {
        if (receivingData) {
          socket.destroy();
          return;
        }

        commandBuffer += chunk.toString("utf8");
        const lines = commandBuffer.split("\r\n");
        commandBuffer = lines.pop() ?? "";

        for (const line of lines) {
          const command = line.toUpperCase();
          if (command.startsWith("EHLO") || command.startsWith("HELO")) {
            socket.write("250-dz23-data-fixture\r\n250 8BITMIME\r\n");
          } else if (command.startsWith("MAIL FROM") || command.startsWith("RCPT TO")) {
            socket.write("250 2.1.0 accepted\r\n");
          } else if (command === "DATA") {
            receivingData = true;
            socket.write("354 3.0.0 send message\r\n");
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

    process.env.DZ23_MAIL_TRANSPORT = "smtp";
    process.env.SMTP_HOST = "127.0.0.1";
    process.env.SMTP_PORT = String(address.port);
    process.env.SMTP_SECURE = "false";
    process.env.SMTP_IGNORE_TLS = "true";

    const { sendOwnedSmtpEmail } = await import("./owned-smtp");

    await expect(
      sendOwnedSmtpEmail({
        from: "sender@example.test",
        to: ["recipient@example.test"],
        subject: "DATA interruption fixture",
        text: "This body is interrupted by the MTA fixture.",
        emailId: "data-interruption-fixture",
      }),
    ).rejects.toThrow();
  }, 15_000);
});
