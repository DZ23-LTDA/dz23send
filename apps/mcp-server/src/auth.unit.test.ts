import { describe, expect, it } from "vitest";
import { extractBearer } from "./auth.js";

describe("DZ23 MCP bearer authentication", () => {
  it("accepts the public API key contract used by DZ23", () => {
    expect(extractBearer("Bearer us_client_0123456789abcdef")).toContain("us_");
  });

  it.each([undefined, "Basic us_client_token", "Bearer revoked", "Bearer us_client_"])(
    "rejects invalid authorization %s",
    (value) => expect(() => extractBearer(value)).toThrow("DZ23 API key"),
  );
});
