import { describe, expect, it, vi } from "vitest";
import { getDz23ApiJson } from "./api-client.js";

describe("DZ23 MCP API client", () => {
  it("forwards the bearer key and parses JSON", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );

    await expect(getDz23ApiJson("https://dz23.test", "/api/v1/domains", "us_client_token", fetcher))
      .resolves.toEqual({ ok: true });
    expect(fetcher).toHaveBeenCalledWith(
      new URL("https://dz23.test/api/v1/domains"),
      { headers: { Authorization: "Bearer us_client_token" } },
    );
  });

  it("does not forward arbitrary upstream error bodies", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("secret upstream diagnostic", { status: 500 }),
    );

    await expect(getDz23ApiJson("https://dz23.test", "/api/v1/domains", "us_client_token", fetcher))
      .rejects.toThrow("DZ23 API request failed with status 500");
  });
});
