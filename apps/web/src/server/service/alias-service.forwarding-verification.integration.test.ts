import { createServer, type Server, type Socket } from "node:net";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "~/server/db";
import { env } from "~/env";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
  resetRedis,
} from "~/test/integration/helpers";
import { createTeam } from "~/test/factories/core";
import {
  createForwardingDestination,
  revokeForwardingDestination,
  rotateForwardingDestinationVerification,
  verifyForwardingDestination,
} from "./alias-service";

const describeIntegration = integrationEnabled ? describe : describe.skip;

function reply(socket: Socket, message: string) {
  socket.write(`${message}\r\n`);
}

function listen(server: Server) {
  return new Promise<number>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("SMTP fixture did not bind");
      resolve(address.port);
    });
  });
}

describeIntegration("forwarding destination verification SMTP path", () => {
  let smtp: Server;
  let smtpPort: number;
  let capturedMessage = "";
  let teamId: number;
  const originalEnv = new Map<string, unknown>();

  beforeEach(async () => {
    await resetDatabase();
    await resetRedis();
    capturedMessage = "";

    const team = await createTeam({ name: "Forwarding verification fixture" });
    teamId = team.id;

    smtp = createServer((socket) => {
      let buffer = "";
      let inData = false;
      reply(socket, "220 dz23-verification-mta ESMTP");
      socket.on("data", (chunk) => {
        buffer += chunk.toString("utf8");
        if (inData) {
          const end = buffer.match(/(?:\r\n|\n)\.(?:\r\n|\n)/);
          if (!end || end.index === undefined) return;
          capturedMessage += buffer.slice(0, end.index);
          buffer = buffer.slice(end.index + end[0].length);
          inData = false;
          reply(socket, "250 2.0.0 queued");
        }

        const lines = buffer.split("\r\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const command = line.toUpperCase();
          if (command.startsWith("EHLO") || command.startsWith("HELO")) {
            reply(socket, "250-dz23-verification-mta\r\n250 8BITMIME");
          } else if (command.startsWith("MAIL FROM") || command.startsWith("RCPT TO")) {
            reply(socket, "250 2.1.0 accepted");
          } else if (command === "DATA") {
            inData = true;
            reply(socket, "354 3.0.0 send message");
          } else if (command === "QUIT") {
            reply(socket, "221 2.0.0 closing");
            socket.end();
          }
        }
      });
    });
    smtpPort = await listen(smtp);

    const mutableEnv = env as unknown as Record<string, unknown>;
    for (const key of ["FROM_EMAIL", "SMTP_HOST", "SMTP_PORT", "SMTP_SECURE", "SMTP_IGNORE_TLS"]) {
      originalEnv.set(key, mutableEnv[key]);
    }
    mutableEnv.FROM_EMAIL = "no-reply@example.test";
    mutableEnv.SMTP_HOST = "127.0.0.1";
    mutableEnv.SMTP_PORT = smtpPort;
    mutableEnv.SMTP_SECURE = false;
    mutableEnv.SMTP_IGNORE_TLS = true;
  });

  afterAll(async () => {
    const mutableEnv = env as unknown as Record<string, unknown>;
    for (const [key, value] of originalEnv) mutableEnv[key] = value;
    await new Promise<void>((resolve) => smtp?.close(() => resolve()));
    await closeIntegrationConnections();
  });

  it("delivers a token through owned SMTP and consumes it once", async () => {
    const result = await createForwardingDestination(teamId, "Destination@Example.Test");
    expect(result.verificationToken).toEqual(expect.any(String));
    expect(capturedMessage).toContain("destination@example.test");
    const normalizedMime = capturedMessage.replace(/=\r?\n/g, "");
    expect(normalizedMime).toContain(result.verificationToken);

    const verified = await verifyForwardingDestination(
      teamId,
      result.destination.id,
      result.verificationToken!,
    );
    expect(verified).toMatchObject({
      id: result.destination.id,
      email: "destination@example.test",
      verifiedAt: expect.any(Date),
    });

    const persisted = await db.forwardingDestination.findUniqueOrThrow({
      where: { id: result.destination.id },
    });
    expect(persisted.verificationTokenHash).toBeNull();
    expect(persisted.verificationTokenExpiresAt).toBeNull();
    await expect(
      verifyForwardingDestination(teamId, result.destination.id, result.verificationToken!),
    ).rejects.toThrow("INVALID_DESTINATION_VERIFICATION");
  });

  it("revalidates, expires, and revokes destinations in the real tenant database", async () => {
    const pending = await createForwardingDestination(teamId, "pending@example.test");
    const rotated = await rotateForwardingDestinationVerification(
      teamId,
      pending.destination.id,
    );
    expect(rotated.verificationToken).toEqual(expect.any(String));

    await expect(
      verifyForwardingDestination(teamId, pending.destination.id, pending.verificationToken!),
    ).rejects.toThrow("INVALID_DESTINATION_VERIFICATION");

    await db.forwardingDestination.update({
      where: { id: pending.destination.id },
      data: { verificationTokenExpiresAt: new Date(Date.now() - 1) },
    });
    await expect(
      verifyForwardingDestination(teamId, pending.destination.id, rotated.verificationToken!),
    ).rejects.toThrow("INVALID_DESTINATION_VERIFICATION");

    const revocable = await createForwardingDestination(teamId, "revocable@example.test");
    await revokeForwardingDestination(teamId, revocable.destination.id);
    await expect(
      db.forwardingDestination.findUnique({ where: { id: revocable.destination.id } }),
    ).resolves.toBeNull();
  }, 15_000);
});
