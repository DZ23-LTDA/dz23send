export interface AuthFailureLimiterOptions {
  maxFailures?: number;
  windowMs?: number;
  lockoutMs?: number;
  delayMs?: number;
  now?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
}

type FailureState = {
  failures: number;
  firstFailureAt: number;
  lockedUntil: number;
};

const defaultSleep = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

/**
 * Bounds online SMTP credential guessing per source and username.
 * This is intentionally process-local; production still needs a distributed
 * enforcement layer (for example fail2ban/CrowdSec) at the deployment edge.
 */
export class SmtpAuthFailureLimiter {
  private readonly failures = new Map<string, FailureState>();
  private readonly maxFailures: number;
  private readonly windowMs: number;
  private readonly lockoutMs: number;
  private readonly delayMs: number;
  private readonly now: () => number;
  private readonly sleep: (milliseconds: number) => Promise<void>;

  constructor(options: AuthFailureLimiterOptions = {}) {
    this.maxFailures = options.maxFailures ?? 5;
    this.windowMs = options.windowMs ?? 15 * 60_000;
    this.lockoutMs = options.lockoutMs ?? 15 * 60_000;
    this.delayMs = options.delayMs ?? 250;
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? defaultSleep;
  }

  async beforeAttempt(key: string): Promise<boolean> {
    const state = this.currentState(key);
    if (!state) return true;
    if (state.lockedUntil > this.now()) return false;

    if (this.delayMs > 0 && state.failures > 0) {
      await this.sleep(Math.min(this.delayMs * 2 ** (state.failures - 1), 2_000));
    }
    return true;
  }

  recordFailure(key: string): void {
    const now = this.now();
    const previous = this.currentState(key);
    const failures = (previous?.failures ?? 0) + 1;
    this.failures.set(key, {
      failures,
      firstFailureAt: previous?.firstFailureAt ?? now,
      lockedUntil: failures >= this.maxFailures ? now + this.lockoutMs : 0,
    });
  }

  recordSuccess(key: string): void {
    this.failures.delete(key);
  }

  isLocked(key: string): boolean {
    return Boolean(this.currentState(key)?.lockedUntil && this.currentState(key)!.lockedUntil > this.now());
  }

  private currentState(key: string): FailureState | undefined {
    const state = this.failures.get(key);
    if (!state) return undefined;
    const now = this.now();
    if (state.lockedUntil > now || now - state.firstFailureAt <= this.windowMs) {
      return state;
    }
    this.failures.delete(key);
    return undefined;
  }
}
