import { describe, expect, it } from "vitest";

import { isBillingRole, isSupportRole, isTeamAdminRole } from "./team-roles";

describe("tenant RBAC role boundaries", () => {
  it.each(["OWNER", "ADMIN"])("allows %s to administer a tenant", (role) => {
    expect(isTeamAdminRole(role)).toBe(true);
  });

  it.each(["BILLING", "SUPPORT", "MEMBER"])(
    "does not allow %s to administer a tenant",
    (role) => {
      expect(isTeamAdminRole(role)).toBe(false);
    },
  );

  it("keeps billing and support scopes narrower than administration", () => {
    expect(isBillingRole("BILLING")).toBe(true);
    expect(isBillingRole("SUPPORT")).toBe(false);
    expect(isSupportRole("SUPPORT")).toBe(true);
    expect(isSupportRole("BILLING")).toBe(false);
  });
});
