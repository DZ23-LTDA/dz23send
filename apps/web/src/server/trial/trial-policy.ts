import { createHmac } from "node:crypto";

export type TrialIdentity = {
  subjectId: string | null | undefined;
  emailVerifiedAt: Date | null | undefined;
  email?: string | null;
};
export type TrialRiskSignals = {
  ip: string | null | undefined;
  deviceFingerprint: string | null | undefined;
  priorIdentityKeys?: readonly string[];
  priorNetworkKeys?: readonly string[];
};
export type TrialDecision =
  | { eligible: true; identityKey: string; networkKey: string; riskScore: 0 }
  | {
      eligible: false;
      reason:
        | "IDENTITY_NOT_VERIFIED"
        | "TRIAL_ALREADY_USED"
        | "RISK_SIGNAL_MISSING"
        | "DISPOSABLE_EMAIL";
      riskScore: number;
    };
const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com",
  "guerrillamail.com",
  "10minutemail.com",
  "tempmail.com",
]);
const normalize = (value: string) => value.trim().toLowerCase();

export function fingerprintTrialSignal(value: string, secret: string) {
  if (!value || !secret)
    throw new Error("TRIAL_FINGERPRINT_CONFIGURATION_MISSING");
  return createHmac("sha256", secret).update(normalize(value)).digest("hex");
}
export function evaluateTrialEligibility(
  identity: TrialIdentity,
  signals: TrialRiskSignals,
  fingerprintSecret: string,
): TrialDecision {
  if (
    !identity.subjectId ||
    !identity.emailVerifiedAt ||
    identity.emailVerifiedAt > new Date()
  )
    return { eligible: false, reason: "IDENTITY_NOT_VERIFIED", riskScore: 100 };
  const domain = identity.email?.split("@").pop();
  if (domain && DISPOSABLE_DOMAINS.has(normalize(domain)))
    return { eligible: false, reason: "DISPOSABLE_EMAIL", riskScore: 100 };
  if (!signals.ip || !signals.deviceFingerprint)
    return { eligible: false, reason: "RISK_SIGNAL_MISSING", riskScore: 80 };
  const identityKey = fingerprintTrialSignal(
    identity.subjectId,
    fingerprintSecret,
  );
  const networkKey = fingerprintTrialSignal(
    `${signals.ip}:${signals.deviceFingerprint}`,
    fingerprintSecret,
  );
  if (
    signals.priorIdentityKeys?.includes(identityKey) ||
    signals.priorNetworkKeys?.includes(networkKey)
  )
    return { eligible: false, reason: "TRIAL_ALREADY_USED", riskScore: 100 };
  return { eligible: true, identityKey, networkKey, riskScore: 0 };
}
export type TrialRateStore = {
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
  ttl(key: string): Promise<number>;
};
export async function enforceTrialAttemptRateLimit(
  store: TrialRateStore,
  key: string,
  limit = 3,
  windowSeconds = 3600,
) {
  const redisKey = `trial:attempt:${key}`;
  const count = await store.incr(redisKey);
  if (count === 1) await store.expire(redisKey, windowSeconds);
  const ttl = await store.ttl(redisKey);
  if (count > limit)
    return {
      allowed: false as const,
      retryAfterSeconds: ttl > 0 ? ttl : windowSeconds,
    };
  return { allowed: true as const, remaining: limit - count };
}
