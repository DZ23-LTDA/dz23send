import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { db } from "~/server/db";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
  resetRedis,
} from "~/test/integration/helpers";

const describeIntegration = integrationEnabled ? describe : describe.skip;

describeIntegration("NextAuth email verification boundary", () => {
  beforeEach(async () => {
    await resetDatabase();
    await resetRedis();
  });

  afterAll(async () => {
    await closeIntegrationConnections();
  });

  it("rejects an arbitrary email and forged token without creating a session", async () => {
    const arbitraryEmail = "attacker-without-mailbox@example.test";
    const beforeUsers = await db.user.count();
    const beforeSessions = await db.session.count();
    const { GET } = await import("./route");

    const response = await GET(
      new Request(
        `http://localhost/api/auth/callback/email?email=${encodeURIComponent(
          arbitraryEmail,
        )}&token=forged-token&callbackUrl=%2Fdashboard`,
      ),
      { params: { nextauth: ["callback", "email"] } },
    );

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toContain("error=Verification");
    expect(response.headers.get("set-cookie") ?? "").not.toContain(
      "session-token",
    );
    expect(await db.user.count()).toBe(beforeUsers);
    expect(await db.session.count()).toBe(beforeSessions);
    await expect(
      db.user.findUnique({ where: { email: arbitraryEmail } }),
    ).resolves.toBeNull();
  });
});
