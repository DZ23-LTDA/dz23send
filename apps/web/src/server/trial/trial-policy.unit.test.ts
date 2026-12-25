import { describe, expect, it, vi } from "vitest";
import {
  enforceTrialAttemptRateLimit,
  evaluateTrialEligibility,
  fingerprintTrialSignal,
} from "./trial-policy";
const verified = {
  subjectId: "user-1",
  emailVerifiedAt: new Date("2026-01-01"),
  email: "user@example.com",
};
const signals = { ip: "198.51.100.10", deviceFingerprint: "device-a" };
describe("trial identity and anti-fraud policy", () => {
  it("rejects an unverified arbitrary email identity", () =>
    expect(
      evaluateTrialEligibility(
        { ...verified, subjectId: "arbitrary", emailVerifiedAt: null },
        signals,
        "test-secret",
      ),
    ).toMatchObject({ eligible: false, reason: "IDENTITY_NOT_VERIFIED" }));
  it("rejects a reused verified identity or network fingerprint", () => {
    const identityKey = fingerprintTrialSignal(
      verified.subjectId,
      "test-secret",
    );
    const result = evaluateTrialEligibility(
      verified,
      { ...signals, priorIdentityKeys: [identityKey] },
      "test-secret",
    );
    expect(result).toMatchObject({
      eligible: false,
      reason: "TRIAL_ALREADY_USED",
    });
    expect(JSON.stringify(result)).not.toContain(verified.subjectId);
  });
  it("fails closed when identity risk signals are missing", () =>
    expect(
      evaluateTrialEligibility(
        verified,
        { ip: null, deviceFingerprint: "device-a" },
        "test-secret",
      ),
    ).toMatchObject({ eligible: false, reason: "RISK_SIGNAL_MISSING" }));
  it("blocks repeated trial attempts server-side", async () => {
    const store = {
      incr: vi.fn().mockResolvedValue(4),
      expire: vi.fn(),
      ttl: vi.fn().mockResolvedValue(3590),
    };
    await expect(
      enforceTrialAttemptRateLimit(store, "opaque-key", 3),
    ).resolves.toMatchObject({ allowed: false, retryAfterSeconds: 3590 });
    expect(store.incr).toHaveBeenCalledWith("trial:attempt:opaque-key");
  });
});
