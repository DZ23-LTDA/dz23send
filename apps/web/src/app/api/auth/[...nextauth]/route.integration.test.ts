import { Role } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ getAll: () => [] })),
  headers: vi.fn(async () => new Headers()),
}));

import { db } from "~/server/db";
import {
  attachUserToTeam,
  createTeam,
  createUser,
} from "~/test/factories/core";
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
      new NextRequest(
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

  it("does not create a session from an email identifier without verification", async () => {
    const arbitraryEmail = "unverified@example.test";
    const { POST } = await import("./route");

    const response = await POST(
      new NextRequest("http://localhost/api/auth/signin/email", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          email: arbitraryEmail,
          callbackUrl: "/dashboard",
        }),
      }),
      { params: { nextauth: ["signin", "email"] } },
    );

    expect(await db.session.count()).toBe(0);
    await expect(
      db.user.findUnique({ where: { email: arbitraryEmail } }),
    ).resolves.toBeNull();
  });

  it("revokes only the changed user's sessions when permissions change", async () => {
    const team = await createTeam({ name: "Session Revocation Team" });
    const admin = await createUser({ email: "admin-session@example.test" });
    const changedUser = await createUser({
      email: "changed-session@example.test",
    });
    await attachUserToTeam(admin.id, team.id, Role.ADMIN);
    await attachUserToTeam(changedUser.id, team.id, Role.MEMBER);

    const expires = new Date(Date.now() + 60 * 60 * 1000);
    await db.session.createMany({
      data: [
        {
          sessionToken: "changed-session-token",
          userId: changedUser.id,
          expires,
        },
        { sessionToken: "admin-session-token", userId: admin.id, expires },
      ],
    });

    const { TeamService } = await import("~/server/service/team-service");
    await TeamService.updateTeamUserRole(
      team.id,
      String(changedUser.id),
      "ADMIN",
    );

    await expect(
      db.session.findUnique({
        where: { sessionToken: "changed-session-token" },
      }),
    ).resolves.toBeNull();
    await expect(
      db.session.findUnique({ where: { sessionToken: "admin-session-token" } }),
    ).resolves.toMatchObject({ userId: admin.id });
  });
});
