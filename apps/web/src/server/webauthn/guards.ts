import { constantTimeStringEqual } from "./crypto";

export function assertChallengeMatches(
  expectedChallenge: string,
  receivedChallenge: string,
) {
  if (!constantTimeStringEqual(expectedChallenge, receivedChallenge)) {
    throw new Error("WebAuthn challenge mismatch");
  }
}

export function assertCounterIsNotReplayed(previous: bigint, next: number) {
  if (!Number.isSafeInteger(next) || BigInt(next) < previous) {
    throw new Error("WebAuthn authenticator counter rollback");
  }
}

export function assertActiveCredential(revokedAt: Date | null | undefined) {
  if (revokedAt) throw new Error("WebAuthn credential is revoked");
}

export function assertCanRemoveCredential(args: {
  activePasskeys: number;
  hasVerifiedEmail: boolean;
  hasOAuthAccount: boolean;
  activeRecoveryCodes: number;
}) {
  const methods =
    (args.activePasskeys > 0 ? 1 : 0) +
    (args.hasVerifiedEmail ? 1 : 0) +
    (args.hasOAuthAccount ? 1 : 0) +
    (args.activeRecoveryCodes > 0 ? 1 : 0);
  if (methods <= 1) {
    throw new Error("Cannot remove the last valid access method");
  }
}
