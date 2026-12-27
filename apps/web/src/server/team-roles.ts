export type TeamRole = "OWNER" | "ADMIN" | "BILLING" | "SUPPORT" | "MEMBER";

/** Roles allowed to administer team membership and tenant configuration. */
export function isTeamAdminRole(role: string): boolean {
  return role === "OWNER" || role === "ADMIN";
}

/** Roles allowed to access billing controls without tenant administration. */
export function isBillingRole(role: string): boolean {
  return isTeamAdminRole(role) || role === "BILLING";
}

/** Roles allowed to perform an explicitly support-scoped read operation. */
export function isSupportRole(role: string): boolean {
  return isTeamAdminRole(role) || role === "SUPPORT";
}
