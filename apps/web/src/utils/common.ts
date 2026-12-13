import { env } from "~/env";

export function isCloud() {
  // DZ23_SAAS_MODE is intentionally server-only. Avoid touching the env
  // proxy for it in client bundles, where server variables throw by design.
  return (
    env.NEXT_PUBLIC_IS_CLOUD ||
    (typeof window === "undefined" && env.DZ23_SAAS_MODE)
  );
}

export function isSaaSMode() {
  return typeof window === "undefined" ? env.DZ23_SAAS_MODE : false;
}

export function isSelfHosted() {
  return !isCloud();
}

export function isEmailCleanupEnabled() {
  const days = env.EMAIL_CLEANUP_DAYS;
  if (days === undefined || isNaN(days) || days <= 0) {
    return false;
  }
  return true;
}
