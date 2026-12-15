export const BILLING_GRACE_PERIOD_DAYS = 7;

export type BillingLifecyclePhase =
  | "ACTIVE"
  | "GRACE"
  | "SUSPENDED"
  | "CANCELED"
  | "REFUNDED";

export type BillingLifecycle = {
  phase: BillingLifecyclePhase;
  entitled: boolean;
  gracePeriodEndsAt: Date | null;
};

export function deriveBillingLifecycle(input: {
  status: string;
  currentPeriodEnd: Date | null;
  now?: Date;
  refunded?: boolean;
}) : BillingLifecycle {
  const now = input.now ?? new Date();
  if (input.refunded) return { phase: "REFUNDED", entitled: false, gracePeriodEndsAt: null };
  if (input.status === "canceled") return { phase: "CANCELED", entitled: false, gracePeriodEndsAt: null };
  if (input.status === "active" || input.status === "trialing") {
    return { phase: "ACTIVE", entitled: true, gracePeriodEndsAt: null };
  }
  if (input.status === "past_due" && input.currentPeriodEnd) {
    const gracePeriodEndsAt = new Date(
      input.currentPeriodEnd.getTime() + BILLING_GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000,
    );
    if (now <= gracePeriodEndsAt) {
      return { phase: "GRACE", entitled: true, gracePeriodEndsAt };
    }
    return { phase: "SUSPENDED", entitled: false, gracePeriodEndsAt };
  }
  return { phase: "SUSPENDED", entitled: false, gracePeriodEndsAt: null };
}

export function billingLifecycleTransition(
  previous: BillingLifecycle,
  next: BillingLifecycle,
) {
  if (previous.phase === next.phase) return null;
  return {
    action: `BILLING_${next.phase}`,
    before: previous.phase,
    after: next.phase,
    entitled: next.entitled,
  };
}
