import { describe, expect, it, vi } from "vitest";
import { SmtpAuthFailureLimiter } from "./auth-failure-limiter";
import { createSmtpServerOptions, smtpAuthLimiterKey } from "./smtp-options";

describe("SMTP AUTH protection", () => {
  it("canonicalizes source and username before selecting a failure bucket", () => {
    expect(smtpAuthLimiterKey(" 198.51.100.7 ", " Attacker ")).toBe(
      "198.51.100.7:attacker",
    );
    expect(smtpAuthLimiterKey("198.51.100.7", "attacker")).toBe(
      smtpAuthLimiterKey(" 198.51.100.7 ", " ATTACKER "),
    );
  });

  it("locks repeated invalid credentials per source and username", async () => {
    const limiter = new SmtpAuthFailureLimiter({ maxFailures: 2, delayMs: 0 });
    const options = createSmtpServerOptions({
      authUsername: "expected",
      baseUrl: "http://localhost:3000",
      allowAuth: true,
      verifyCredentials: async () => null,
      authFailureLimiter: limiter,
    });
    const onAuth = options.onAuth as NonNullable<typeof options.onAuth>;
    const session = { secure: true, remoteAddress: "198.51.100.7" };

    const authenticate = () =>
      new Promise<Error | undefined>((resolve) => {
        onAuth(
          { username: "attacker", password: "wrong", method: "PLAIN" },
          session as never,
          (error) => resolve(error),
        );
      });

    await expect(authenticate()).resolves.toMatchObject({
      message: "Invalid username or password",
    });
    await expect(authenticate()).resolves.toMatchObject({
      message: "Invalid username or password",
    });
    await expect(authenticate()).resolves.toMatchObject({
      message: "Too many authentication attempts",
    });
  });

  it("does not let case or whitespace variants bypass the lockout bucket", async () => {
    const limiter = new SmtpAuthFailureLimiter({ maxFailures: 2, delayMs: 0 });
    const options = createSmtpServerOptions({
      authUsername: "expected",
      baseUrl: "http://localhost:3000",
      allowAuth: true,
      verifyCredentials: async () => null,
      authFailureLimiter: limiter,
    });
    const onAuth = options.onAuth as NonNullable<typeof options.onAuth>;
    const session = { secure: true, remoteAddress: " 198.51.100.7 " };

    const authenticate = (username: string) =>
      new Promise<Error | undefined>((resolve) => {
        onAuth(
          { username, password: "wrong", method: "PLAIN" },
          session as never,
          (error) => resolve(error),
        );
      });

    await expect(authenticate("attacker")).resolves.toMatchObject({
      message: "Invalid username or password",
    });
    await expect(authenticate(" ATTACKER ")).resolves.toMatchObject({
      message: "Invalid username or password",
    });
    await expect(authenticate("attacker")).resolves.toMatchObject({
      message: "Too many authentication attempts",
    });
  });

  it("fails closed when the auth failure limiter is unavailable", async () => {
    const limiter = new SmtpAuthFailureLimiter({ delayMs: 0 });
    vi.spyOn(limiter, "beforeAttempt").mockRejectedValue(
      new Error("limiter unavailable"),
    );
    const options = createSmtpServerOptions({
      authUsername: "expected",
      baseUrl: "http://localhost:3000",
      allowAuth: true,
      verifyCredentials: async () => "tenant-token",
      authFailureLimiter: limiter,
    });
    const onAuth = options.onAuth as NonNullable<typeof options.onAuth>;

    await expect(
      new Promise<Error | undefined>((resolve) =>
        onAuth(
          { username: "attacker", password: "wrong", method: "PLAIN" },
          { secure: true, remoteAddress: "198.51.100.7" } as never,
          (error) => resolve(error),
        ),
      ),
    ).resolves.toMatchObject({ message: "SMTP authentication unavailable" });
  });

  it("rejects authenticated listener configuration without a tenant verifier", () => {
    expect(() =>
      createSmtpServerOptions({
        authUsername: "expected",
        baseUrl: "http://localhost:3000",
        allowAuth: true,
      }),
    ).toThrow(
      "SMTP AUTH requires a tenant-scoped credential verifier; static authentication is disabled",
    );
  });
});
