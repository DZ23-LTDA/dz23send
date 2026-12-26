import { describe, expect, it } from "vitest";
import {
  assertCanRemoveCredential,
  assertChallengeMatches,
  assertCounterIsNotReplayed,
  assertActiveCredential,
} from "./guards";

describe("WebAuthn security guards", () => {
  it("rejects a challenge replay or mismatch", () => {
    expect(() => assertChallengeMatches("one", "two")).toThrow(
      "challenge mismatch",
    );
    expect(() => assertChallengeMatches("one", "one")).not.toThrow();
  });

  it("rejects authenticator counter rollback", () => {
    expect(() => assertCounterIsNotReplayed(5n, 4)).toThrow(
      "counter rollback",
    );
    expect(() => assertCounterIsNotReplayed(5n, 5)).not.toThrow();
  });

  it("rejects revoked credentials", () => {
    expect(() => assertActiveCredential(new Date())).toThrow("revoked");
    expect(() => assertActiveCredential(null)).not.toThrow();
  });

  it("does not allow removal of the last valid access method", () => {
    expect(() =>
      assertCanRemoveCredential({
        activePasskeys: 1,
        hasVerifiedEmail: false,
        hasOAuthAccount: false,
        activeRecoveryCodes: 0,
      }),
    ).toThrow("last valid access method");

    expect(() =>
      assertCanRemoveCredential({
        activePasskeys: 1,
        hasVerifiedEmail: true,
        hasOAuthAccount: false,
        activeRecoveryCodes: 0,
      }),
    ).not.toThrow();
  });
});
