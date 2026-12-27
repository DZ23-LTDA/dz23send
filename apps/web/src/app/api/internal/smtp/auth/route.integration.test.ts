import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { authenticateApiKey } from "~/server/public-api/auth";
import { createTeam } from "~/test/factories/core";
import {
  createSmtpCredential,
  decodeSmtpCredentialToken,
  revokeSmtpCredential,
} from "~/server/service/smtp-credential-service";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
  resetRedis,
} from "~/test/integration/helpers";

const describeIntegration = integrationEnabled ? describe : describe.skip;

describeIntegration("SMTP auth control-plane integration", () => {
  const token = "smtp-control-plane-test-token-0123456789";
  const previousToken = process.env.DZ23_SMTP_AUTH_TOKEN;

  beforeEach(async () => {
    process.env.DZ23_SMTP_AUTH_TOKEN = token;
    await resetDatabase();
    await resetRedis();
  });

  afterAll(async () => {
    if (previousToken === undefined) delete process.env.DZ23_SMTP_AUTH_TOKEN;
    else process.env.DZ23_SMTP_AUTH_TOKEN = previousToken;
    await closeIntegrationConnections();
  });

  it("creates, authenticates through HTTP, authorizes API send, and rejects after revocation", async () => {
    const team = await createTeam({ name: "SMTP auth integration" });
    const created = await createSmtpCredential({
      teamId: team.id,
      name: "Integration submission",
    });
    const { POST } = await import("./route");

    const response = await POST(
      new Request("http://localhost/api/internal/smtp/auth", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "X-DZ23-SMTP-Source": "127.0.0.1",
        },
        body: JSON.stringify({
          username: created.credential.username,
          secret: created.secret,
        }),
      }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { token: string };
    const decoded = decodeSmtpCredentialToken(body.token);
    expect(decoded).toEqual({
      username: created.credential.username,
      secret: created.secret,
    });

    const authorizedTeam = await authenticateApiKey(body.token);
    expect(authorizedTeam.id).toBe(team.id);
    expect(authorizedTeam.apiKey.permission).toBe("SENDING");

    expect(
      (
        await revokeSmtpCredential({
          id: created.credential.id,
          teamId: team.id,
        })
      ).count,
    ).toBe(1);
    const revoked = await POST(
      new Request("http://localhost/api/internal/smtp/auth", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "X-DZ23-SMTP-Source": "127.0.0.1",
        },
        body: JSON.stringify({
          username: created.credential.username,
          secret: created.secret,
        }),
      }),
    );
    expect(revoked.status).toBe(401);
  });

  it("rejects an oversized authentication payload before parsing credentials", async () => {
    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/internal/smtp/auth", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "Content-Length": "65537",
          "X-DZ23-SMTP-Source": "127.0.0.1",
        },
        body: JSON.stringify({ username: "u", secret: "s" }),
      }),
    );

    expect(response.status).toBe(413);
  });

  it("locks out repeated invalid credentials per source and username", async () => {
    const team = await createTeam({ name: "SMTP auth lockout integration" });
    const created = await createSmtpCredential({
      teamId: team.id,
      name: "Lockout submission",
    });
    const { POST } = await import("./route");
    const request = () =>
      POST(
        new Request("http://localhost/api/internal/smtp/auth", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            "X-DZ23-SMTP-Source": "192.0.2.10",
          },
          body: JSON.stringify({
            username: created.credential.username,
            secret: "wrong-secret",
          }),
        }),
      );

    for (let attempt = 0; attempt < 5; attempt++) {
      expect((await request()).status).toBe(401);
    }
    const locked = await request();
    expect(locked.status).toBe(429);
    expect(locked.headers.get("Retry-After")).toBeTruthy();
  });

  it("locks out username rotation from one source", async () => {
    const { POST } = await import("./route");
    const request = (username: string) =>
      POST(
        new Request("http://localhost/api/internal/smtp/auth", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            "X-DZ23-SMTP-Source": "198.51.100.20",
          },
          body: JSON.stringify({ username, secret: "wrong-secret" }),
        }),
      );

    for (let attempt = 0; attempt < 20; attempt++) {
      expect(
        (await request(`rotating-user-${attempt}@example.test`)).status,
      ).toBe(401);
    }
    expect((await request("rotating-user-final@example.test")).status).toBe(
      429,
    );
  });
});
