import { describe, expect, it } from "vitest";

import {
  canAccessTeamResource,
  isBillingRole,
  isSupportRole,
  isTeamAdminRole,
} from "./team-roles";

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

  it.each(["OWNER", "ADMIN"])(
    "allows %s across the tenant control resources",
    (role) => {
      for (const resource of [
        "TEAM_ADMIN",
        "BILLING",
        "API_KEYS",
        "AUDIT_LOG",
        "SUPPORT",
      ] as const) {
        expect(canAccessTeamResource(role, resource, "read")).toBe(true);
        expect(canAccessTeamResource(role, resource, "write")).toBe(true);
        expect(canAccessTeamResource(role, resource, "manage")).toBe(true);
      }
    },
  );

  it("allows Billing only to read/write billing and denies administrative resources", () => {
    expect(canAccessTeamResource("BILLING", "BILLING", "read")).toBe(true);
    expect(canAccessTeamResource("BILLING", "BILLING", "write")).toBe(true);
    expect(canAccessTeamResource("BILLING", "BILLING", "manage")).toBe(false);
    expect(canAccessTeamResource("BILLING", "API_KEYS", "read")).toBe(false);
    expect(canAccessTeamResource("BILLING", "TEAM_ADMIN", "write")).toBe(false);
  });

  it("allows Support only to read the support resource", () => {
    expect(canAccessTeamResource("SUPPORT", "SUPPORT", "read")).toBe(true);
    expect(canAccessTeamResource("SUPPORT", "SUPPORT", "write")).toBe(false);
    expect(canAccessTeamResource("SUPPORT", "AUDIT_LOG", "read")).toBe(false);
    expect(canAccessTeamResource("SUPPORT", "BILLING", "read")).toBe(false);
  });

  it.each(["MEMBER", "unknown"])(
    "denies %s from tenant control resources by default",
    (role) => {
      expect(canAccessTeamResource(role, "TEAM_ADMIN", "read")).toBe(false);
      expect(canAccessTeamResource(role, "BILLING", "write")).toBe(false);
      expect(canAccessTeamResource(role, "SUPPORT", "read")).toBe(false);
    },
  );

  it("allows Member operational access but not module administration", () => {
    for (const resource of ["SEND", "FORWARD", "MAILBOX"] as const) {
      expect(canAccessTeamResource("MEMBER", resource, "read")).toBe(true);
      expect(canAccessTeamResource("MEMBER", resource, "write")).toBe(true);
      expect(canAccessTeamResource("MEMBER", resource, "manage")).toBe(false);
    }
    expect(canAccessTeamResource("MEMBER", "TEMPLATES", "read")).toBe(true);
    expect(canAccessTeamResource("MEMBER", "TEMPLATES", "write")).toBe(true);
    expect(canAccessTeamResource("MEMBER", "DASHBOARD", "read")).toBe(true);
    expect(canAccessTeamResource("MEMBER", "DASHBOARD", "manage")).toBe(false);
    expect(canAccessTeamResource("MEMBER", "CONTACTS", "read")).toBe(true);
    expect(canAccessTeamResource("MEMBER", "CONTACTS", "write")).toBe(true);
    expect(canAccessTeamResource("SUPPORT", "CONTACTS", "write")).toBe(false);
  });

  it("allows Billing to read dashboard metrics without template access", () => {
    expect(canAccessTeamResource("BILLING", "DASHBOARD", "read")).toBe(true);
    expect(canAccessTeamResource("BILLING", "TEMPLATES", "read")).toBe(false);
  });
});
