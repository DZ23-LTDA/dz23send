import { describe, expect, it, vi } from "vitest";
import {
  getDz23ApiJson,
  MCP_IDEMPOTENCY_RETRY_DELAYS_MS,
  MCP_MAX_UPSTREAM_RESPONSE_BYTES,
  MCP_UPSTREAM_TIMEOUT_MS,
} from "./api-client.js";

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
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "INTERNAL_SERVER_ERROR",
            message: "postgres password=do-not-expose /srv/app/src/index.ts",
          },
        }),
        { status: 500, headers: { "content-type": "application/json" } },
      ),
    );

    let error: unknown;
    try {
      await getDz23ApiJson(
        "https://dz23.test",
        "/api/v1/domains",
        "us_client_token",
        fetcher,
      );
    } catch (value) {
      error = value;
    }
    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).toBe(
      "DZ23 API request failed with status 500 (INTERNAL_SERVER_ERROR)",
    );
    expect(message).not.toContain("password");
    expect(message).not.toContain("/srv/app");
  });

  it("retries only a transient idempotency conflict", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: "NOT_UNIQUE",
              message:
                "Request with same Idempotency-Key is in progress. Retry later.",
            },
          }),
          { status: 409, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ emailId: "email-1" }), { status: 200 }),
      );

    await expect(
      getDz23ApiJson(
        "https://dz23.test",
        "/api/v1/emails",
        "us_client_token",
        fetcher,
      ),
    ).resolves.toEqual({ emailId: "email-1" });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(MCP_IDEMPOTENCY_RETRY_DELAYS_MS).toEqual([100, 200, 400, 800]);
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

  it("rejects an upstream response over the MCP response budget", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("x".repeat(MCP_MAX_UPSTREAM_RESPONSE_BYTES + 1), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    await expect(
      getDz23ApiJson(
        "https://dz23.test",
        "/api/v1/domains",
        "us_client_token",
        fetcher,
      ),
    ).rejects.toThrow("UPSTREAM_RESPONSE_TOO_LARGE");
  });

  it("removes sensitive fields from read responses, including nested event data", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: "email-1",
          token: "do-not-expose",
          emailEvents: [
            {
              status: "BOUNCED",
              data: {
                reason: "policy",
                password: "do-not-expose",
                internalPath: "/srv/app/private",
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    await expect(
      getDz23ApiJson(
        "https://dz23.test",
        "/api/v1/emails/email-1",
        "us_client_token",
        fetcher,
      ),
    ).resolves.toEqual({
      id: "email-1",
      emailEvents: [
        {
          status: "BOUNCED",
          data: { reason: "policy", internalPath: "/srv/app/private" },
        },
      ],
    });
  });

  it("redacts camelCase and suffixed secret fields recursively", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          refreshToken: "refresh-secret",
          accessToken: "access-secret",
          smtpPassword: "smtp-secret",
          clientSecret: "client-secret",
          privateKey: "private-key",
          nested: { webhookSigningSecret: "nested-secret" },
          safe: "kept",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const result = await getDz23ApiJson(
      "https://dz23.test",
      "/api/v1/domains",
      "us_client_token",
      fetcher,
    );

    expect(result).toEqual({ safe: "kept", nested: {} });
    expect(JSON.stringify(result)).not.toMatch(
      /refresh-secret|access-secret|smtp-secret|client-secret|private-key|nested-secret/,
    );
  });
});
