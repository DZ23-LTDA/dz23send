import { describe, expect, it, vi } from "vitest";
import { createRspamdDkimControllerBoundary } from "./rspamd-dkim-controller";

function response(status: number) {
  return new Response("{}", { status });
}

describe("Rspamd controller boundary", () => {
  it("checks controller state after a map write and sends the password header", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(200))
      .mockResolvedValueOnce(response(200));
    const boundary = createRspamdDkimControllerBoundary({
      baseUrl: "http://rspamd:11334/",
      password: "controller-secret",
      fetchImpl,
    });

    await boundary.refresh();
    await expect(boundary.healthcheck()).resolves.toBe(true);

    expect(fetchImpl).toHaveBeenNthCalledWith(
      1,
      new URL("http://rspamd:11334/stat"),
      expect.objectContaining({
        method: "GET",
        headers: { Password: "controller-secret" },
      }),
    );
    expect(fetchImpl).toHaveBeenNthCalledWith(
      2,
      new URL("http://rspamd:11334/ping"),
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("fails closed for controller errors and rejects credential-bearing URLs", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response(503));
    const boundary = createRspamdDkimControllerBoundary({
      baseUrl: "http://rspamd:11334",
      fetchImpl,
    });

    await expect(boundary.refresh()).rejects.toThrow("HTTP 503");
    await expect(boundary.healthcheck()).resolves.toBe(false);
    expect(() =>
      createRspamdDkimControllerBoundary({
        baseUrl: "http://user:password@rspamd:11334",
      }),
    ).toThrow("must not contain credentials");
    expect(() =>
      createRspamdDkimControllerBoundary({
        baseUrl: "http://external.example:11334",
      }),
    ).toThrow("local/internal");
    expect(() =>
      createRspamdDkimControllerBoundary({
        baseUrl: "https://external.example:11334",
      }),
    ).toThrow("not allowlisted");
    expect(() =>
      createRspamdDkimControllerBoundary({
        baseUrl: "http://rspamd:11334",
        timeoutMs: 99,
      }),
    ).toThrow("between 100 and 60000");
  });
});
