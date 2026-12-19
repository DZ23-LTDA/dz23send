import { describe, expect, it, vi } from "vitest";
import { getDz23ApiJson, MCP_UPSTREAM_TIMEOUT_MS } from "./api-client.js";

describe("DZ23 MCP API client", () => {
  it("forwards the bearer key and parses JSON", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ ok: true }), { status: 200 }),
      );

    await expect(
      getDz23ApiJson(
        "https://dz23.test",
        "/api/v1/domains",
        "us_client_token",
        fetcher,
      ),
    ).resolves.toEqual({ ok: true });
    expect(fetcher).toHaveBeenCalledWith(
      new URL("https://dz23.test/api/v1/domains"),
      expect.objectContaining({
        headers: { Authorization: "Bearer us_client_token" },
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("does not forward arbitrary upstream error bodies", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response("secret upstream diagnostic", { status: 500 }),
      );

    await expect(
      getDz23ApiJson(
        "https://dz23.test",
        "/api/v1/domains",
        "us_client_token",
        fetcher,
      ),
    ).rejects.toThrow("DZ23 API request failed with status 500");
  });

  it("bounds every upstream request with the MCP timeout", async () => {
    let signal: AbortSignal | undefined;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async (_input, init) => {
        signal = init?.signal as AbortSignal;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      });

    await expect(
      getDz23ApiJson(
        "https://dz23.test",
        "/api/v1/domains",
        "us_client_token",
        fetcher,
      ),
    ).resolves.toEqual({ ok: true });
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal?.aborted).toBe(false);
    expect(MCP_UPSTREAM_TIMEOUT_MS).toBe(10_000);
  });
});
