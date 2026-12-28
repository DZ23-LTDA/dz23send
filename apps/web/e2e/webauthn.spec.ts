import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";
import type { BrowserContext } from "@playwright/test";

const prisma = new PrismaClient();
const e2eEmail = "passkey-e2e@example.test";
const e2eBaseURL = process.env.WEBAUTHN_E2E_BASE_URL ?? "http://localhost:3000";
const secureCookies = e2eBaseURL.startsWith("https:");
let e2eTeamId: number | undefined;

async function createAuthenticatedSession() {
  const user = await prisma.user.upsert({
    where: { email: e2eEmail },
    update: {
      emailVerified: new Date(),
      passkeyOnboardingDismissedAt: new Date(),
    },
    create: {
      email: e2eEmail,
      name: "Passkey E2E",
      emailVerified: new Date(),
      passkeyOnboardingDismissedAt: new Date(),
    },
  });

  const team = await prisma.team.create({
    data: {
      name: "Passkey E2E Team",
      teamUsers: {
        create: { userId: user.id, role: "ADMIN" },
      },
    },
  });
  e2eTeamId = team.id;

  await prisma.passkeyCredential.deleteMany({ where: { userId: user.id } });
  await prisma.webAuthnChallenge.deleteMany({ where: { userId: user.id } });
  await prisma.session.deleteMany({ where: { userId: user.id } });

  const sessionToken = randomBytes(32).toString("base64url");
  await prisma.session.create({
    data: {
      sessionToken,
      userId: user.id,
      expires: new Date(Date.now() + 60 * 60 * 1000),
    },
  });

  return sessionToken;
}

async function addSessionCookies(
  context: BrowserContext,
  sessionToken: string,
) {
  await context.addCookies([
    {
      name: secureCookies
        ? "__Secure-next-auth.session-token"
        : "next-auth.session-token",
      value: sessionToken,
      url: e2eBaseURL,
      httpOnly: true,
      secure: secureCookies,
      sameSite: "Lax",
    },
  ]);
}

test.describe("Passkeys in the browser", () => {
  test.beforeAll(async () => {
    await prisma.$connect();
  });

  test.afterAll(async () => {
    if (e2eTeamId !== undefined) {
      await prisma.team.delete({ where: { id: e2eTeamId } });
    }
    await prisma.user.deleteMany({ where: { email: e2eEmail } });
    await prisma.$disconnect();
  });

  test("registers a local credential and uses it to sign in", async ({
    page,
    context,
  }) => {
    const browserDiagnostics: string[] = [];
    const passkeyAlert = page.locator('p[role="alert"]');
    page.on("pageerror", (error) => {
      browserDiagnostics.push(`pageerror:${error.name}:${error.message}`);
    });
    page.on("console", (message) => {
      if (message.type() === "error") {
        browserDiagnostics.push(`console:${message.text()}`);
      }
    });
    page.on("response", async (response) => {
      if (response.url().includes("/api/auth/passkeys/authenticate/")) {
        let body = "unavailable";
        try {
          body = await response.text();
        } catch {
          // Playwright may lose the body after the page navigates; status and
          // URL remain useful evidence and must not fail the product test.
        }
        browserDiagnostics.push(`response:${response.status()}:${body}`);
      }
    });
    const sessionToken = await createAuthenticatedSession();
    await addSessionCookies(context, sessionToken);
    const seededSessionCookie = (await context.cookies()).find((cookie) =>
      cookie.name.includes("next-auth.session-token"),
    );
    expect(seededSessionCookie?.value).toBe(sessionToken);

    const cdp = await context.newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });

    const settingsResponse = await page.goto("/settings/security");
    console.log(
      `Passkey E2E settings navigation: status=${settingsResponse?.status()} url=${page.url()}`,
    );
    if (!page.url().endsWith("/settings/security")) {
      throw new Error(`Settings navigation redirected to ${page.url()}`);
    }
    await expect(
      page.getByRole("heading", { name: "Chaves de acesso" }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Adicionar nova chave de acesso" })
      .click();
    await expect(page.getByRole("status")).toContainText(
      "Chave de acesso adicionada.",
    );
    await expect(page.getByText("Passkey", { exact: true })).toBeVisible();

    await context.clearCookies();
    await page.goto("/login");
    await page
      .getByRole("button", { name: "Entrar com chave de acesso" })
      .click();
    await Promise.race([
      page.waitForURL("**/dashboard", {
        waitUntil: "domcontentloaded",
        timeout: 15_000,
      }),
      page
        .locator('p[role="alert"]')
        .waitFor({ state: "visible", timeout: 15_000 })
        .then(async () => {
          throw new Error(
            `Passkey login rejected: ${(await passkeyAlert.innerText()) || "empty alert"}; diagnostics=${browserDiagnostics.join(" | ") || "none"}`,
          );
        }),
    ]);
    await page.waitForTimeout(1_000);
    const settledUrl = page.url();

    const sessionProbe = await page.evaluate(async () => {
      const response = await fetch("/api/auth/session");
      return { status: response.status, body: await response.text() };
    });
    console.log(
      `Passkey E2E settled URL: ${settledUrl}; session probe: ${JSON.stringify(sessionProbe)}`,
    );
    expect(settledUrl).toMatch(/\/dashboard$/);
    expect(sessionProbe.status).toBe(200);
    expect(sessionProbe.body).toContain(e2eEmail);

    const authenticatedSessionCookie = (await context.cookies()).find(
      (cookie) => cookie.name.includes("next-auth.session-token"),
    );
    expect(authenticatedSessionCookie?.value).toBeTruthy();
    expect(authenticatedSessionCookie?.value).not.toBe(sessionToken);
    expect(authenticatedSessionCookie).toMatchObject({
      httpOnly: true,
      sameSite: "Lax",
    });

    const crossOriginSignOut = await context.request.post(
      `${e2eBaseURL}/api/auth/signout`,
      {
        maxRedirects: 0,
        headers: {
          origin: "https://attacker.example.test",
          referer: "https://attacker.example.test/",
        },
        form: { callbackUrl: "/" },
      },
    );
    expect([302, 303]).toContain(crossOriginSignOut.status());
    expect(crossOriginSignOut.headers().location).toContain("csrf=true");

    await page.getByRole("button", { name: /Passkey E2E/i }).click();
    await page.getByRole("menuitem", { name: "Sair" }).click();
    await expect(page).toHaveURL(/\/login\?/);
    await expect(
      page.getByRole("button", { name: "Entrar com chave de acesso" }),
    ).toBeVisible();
  });
});
