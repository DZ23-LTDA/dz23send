import { describe, expect, it } from "vitest";

import {
  ACTIVE_TEAM_COOKIE,
  parseActiveTeamCookie,
  serializeActiveTeamCookie,
} from "./team-selection";

describe("active team selection cookie", () => {
  it("round-trips a signed team id", () => {
    const value = serializeActiveTeamCookie(42);

    expect(
      parseActiveTeamCookie(
        new Headers({ cookie: `${ACTIVE_TEAM_COOKIE}=${value}` }),
      ),
    ).toBe(42);
  });

  it("rejects tampered or invalid cookies", () => {
    expect(
      parseActiveTeamCookie(
        new Headers({ cookie: `${ACTIVE_TEAM_COOKIE}=42.tampered` }),
      ),
    ).toBeNull();
    expect(
      parseActiveTeamCookie(
        new Headers({ cookie: `${ACTIVE_TEAM_COOKIE}=not-a-team` }),
      ),
    ).toBeNull();
  });
});
