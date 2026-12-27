export type TeamRole = "OWNER" | "ADMIN" | "BILLING" | "SUPPORT" | "MEMBER";

export type TeamResource =
  | "TEAM_ADMIN"
  | "BILLING"
  | "API_KEYS"
  | "AUDIT_LOG"
  | "SUPPORT"
  | "SEND"
  | "FORWARD"
  | "MAILBOX"
  | "TEMPLATES"
  | "DASHBOARD"
  | "CONTACTS";

export type TeamAction = "read" | "write" | "manage";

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

/**
 * The tenant resource matrix is intentionally deny-by-default. Resource
 * procedures should use the narrowest role helper rather than comparing raw
 * role strings in individual routers.
 */
export function canAccessTeamResource(
  role: string,
  resource: TeamResource,
  action: TeamAction,
): boolean {
  if (isTeamAdminRole(role)) return true;

  if (role === "BILLING") {
    return (
      (resource === "BILLING" && (action === "read" || action === "write")) ||
      (resource === "DASHBOARD" && action === "read")
    );
  }

  if (role === "SUPPORT") {
    return resource === "SUPPORT" && action === "read";
  }

  if (role === "MEMBER") {
    return (
      (resource === "SEND" ||
        resource === "FORWARD" ||
        resource === "MAILBOX" ||
        resource === "TEMPLATES" ||
        resource === "DASHBOARD" ||
        resource === "CONTACTS") &&
      (action === "read" || action === "write")
    );
  }

  return false;
}
