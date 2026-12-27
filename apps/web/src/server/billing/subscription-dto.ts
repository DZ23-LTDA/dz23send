import type { Subscription } from "@prisma/client";

export type SafePaymentMethod =
  | {
      type: "card";
      brand: string | null;
      last4: string | null;
      expMonth: number | null;
      expYear: number | null;
    }
  | { type: "manual" }
  | null;

export type SafeSubscriptionDetails = Pick<
  Subscription,
  "status" | "currentPeriodEnd" | "currentPeriodStart" | "cancelAtPeriodEnd"
> & {
  paymentMethod: SafePaymentMethod;
};

/** Fields allowed to cross the billing subscription API boundary. */
export const SAFE_SUBSCRIPTION_SELECT = {
  status: true,
  currentPeriodEnd: true,
  currentPeriodStart: true,
  cancelAtPeriodEnd: true,
  paymentMethod: true,
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function safeString(value: unknown, maxLength: number): string | null {
  return typeof value === "string" && value.length <= maxLength ? value : null;
}

function safeInteger(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
    ? value
    : null;
}

export function toSafePaymentMethod(raw: string | null): SafePaymentMethod {
  if (!raw) return null;

  const trimmed = raw.trim();
  if (trimmed === "MANUAL") return { type: "manual" };

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed) as unknown;
  } catch {
    return null;
  }

  if (!isRecord(parsed) || parsed.type !== "card" || !isRecord(parsed.card)) {
    return null;
  }

  const last4 = safeString(parsed.card.last4, 4);
  return {
    type: "card",
    brand: safeString(parsed.card.brand, 32),
    last4: last4 && /^\d{4}$/.test(last4) ? last4 : null,
    expMonth: safeInteger(parsed.card.exp_month, 1, 12),
    expYear: safeInteger(parsed.card.exp_year, 2000, 9999),
  };
}

export function toSafeSubscriptionDetails(
  subscription: Pick<
    Subscription,
    | "status"
    | "currentPeriodEnd"
    | "currentPeriodStart"
    | "cancelAtPeriodEnd"
    | "paymentMethod"
  > | null,
): SafeSubscriptionDetails | null {
  if (!subscription) return null;

  return {
    status: subscription.status,
    currentPeriodEnd: subscription.currentPeriodEnd,
    currentPeriodStart: subscription.currentPeriodStart,
    cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
    paymentMethod: toSafePaymentMethod(subscription.paymentMethod),
  };
}
