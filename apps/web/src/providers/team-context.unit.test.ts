import { describe, expect, it } from "vitest";

import { getCurrentTeam } from "./team-context";

const team = (id: number, selected: boolean) => ({
  id,
  name: `Team ${id}`,
  createdAt: new Date(),
  updatedAt: new Date(),
  plan: "FREE" as const,
  isActive: true,
  isBlocked: false,
  freePlanAllowed: true,
  selected,
});

describe("team context selection", () => {
  it("uses the server-selected tenant", () => {
    expect(getCurrentTeam([team(1, false), team(2, true)])?.id).toBe(2);
  });

  it("does not infer a tenant when the server did not select one", () => {
    expect(getCurrentTeam([team(1, false)])).toBeNull();
    expect(getCurrentTeam([team(1, false), team(2, false)])).toBeNull();
  });
});
