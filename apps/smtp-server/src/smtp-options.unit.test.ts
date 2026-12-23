import { describe, expect, it } from "vitest";
import { SmtpAuthFailureLimiter } from "./auth-failure-limiter";
import { createSmtpServerOptions } from "./smtp-options";

describe("SMTP AUTH protection", () => {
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
