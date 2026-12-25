import { createServer } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";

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

describe("owned SMTP DATA handling", () => {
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
          } else if (
            command.startsWith("MAIL FROM") ||
            command.startsWith("RCPT TO")
          ) {
            socket.write("250 2.1.0 accepted\r\n");
          } else if (command === "DATA") {
            receivingData = true;
            socket.write("354 3.0.0 send message\r\n");
          }
        }
      });
    });
    servers.push(server);

    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve()),
    );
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

  it("accepts MIME and keeps valid headers while rejecting header injection", async () => {
    let message = "";
    let receivingData = false;
    const rcptCommands: string[] = [];
    const server = createServer((socket) => {
      let commandBuffer = "";
      socket.write("220 dz23-success-fixture ESMTP\r\n");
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
            socket.write("250-dz23-success-fixture\r\n250 8BITMIME\r\n");
          } else if (command.startsWith("MAIL FROM")) {
            socket.write("250 2.1.0 accepted\r\n");
          } else if (command.startsWith("RCPT TO")) {
            rcptCommands.push(line);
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

    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve()),
    );
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("SMTP fixture did not expose a TCP port");
    }

    const previous = {
      SMTP_HOST: process.env.SMTP_HOST,
      SMTP_PORT: process.env.SMTP_PORT,
      SMTP_SECURE: process.env.SMTP_SECURE,
      SMTP_IGNORE_TLS: process.env.SMTP_IGNORE_TLS,
    };
    process.env.DZ23_MAIL_TRANSPORT = "smtp";
    process.env.SMTP_HOST = "127.0.0.1";
    process.env.SMTP_PORT = String(address.port);
    process.env.SMTP_SECURE = "false";
    process.env.SMTP_IGNORE_TLS = "true";

    try {
      vi.resetModules();
      const { sendOwnedSmtpEmail } = await import("./owned-smtp");
      await sendOwnedSmtpEmail({
        from: "sender@example.test",
        to: ["recipient@example.test"],
        bcc: ["hidden@example.test"],
        subject: "MIME success fixture",
        text: "safe body",
        headers: {
          "X-Safe": "kept",
          "X-Injected": "blocked\r\nInjected: true",
        },
        unsubUrl: "https://example.test/unsubscribe?id=fixture",
        emailId: "smtp-success-fixture",
      });

      expect(message).toMatch(
        /^Message-ID: <smtp-success-fixture@dz23\.local>$/m,
      );
      expect(message).toMatch(/^Date: .+$/m);
      expect(message).toMatch(/^MIME-Version: 1\.0$/m);
      expect(message).toMatch(/^X-Safe: kept$/m);
      expect(message).not.toContain("Injected: true");
      expect(message).not.toMatch(/^Bcc:/im);
      expect(message).not.toContain("hidden@example.test");
      expect(rcptCommands).toEqual(
        expect.arrayContaining([
          expect.stringContaining("RCPT TO:<recipient@example.test>"),
          expect.stringContaining("RCPT TO:<hidden@example.test>"),
        ]),
      );
      expect(message).toMatch(
        /^List-Unsubscribe: <https:\/\/example\.test\/unsubscribe\?id=fixture>$/m,
      );
      expect(message).toMatch(
        /^List-Unsubscribe-Post: List-Unsubscribe=One-Click$/m,
      );
      expect(message).toContain("safe body");
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  }, 15_000);
});
