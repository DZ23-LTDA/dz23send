import { beforeEach, describe, expect, it, vi } from "vitest";

const { logger, unsubscribeContactFromLink } = vi.hoisted(() => ({
  logger: {
    warn: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
  },
  unsubscribeContactFromLink: vi.fn(),
}));

vi.mock("~/server/logger/log", () => ({ logger }));
vi.mock("~/server/service/campaign-service", () => ({
  unsubscribeContactFromLink,
}));

import { POST } from "./route";

describe("one-click unsubscribe log boundary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    unsubscribeContactFromLink.mockResolvedValue({ id: "contact-456" });
  });

  it("does not log the unsubscribe token or query string", async () => {
    const secretHash = "unsubscribe-secret-token";
    const response = await POST(
      new Request(
        `http://localhost/api/unsubscribe-oneclick?id=campaign-123&hash=${secretHash}`,
        { method: "POST" },
      ) as never,
    );

    expect(response.status).toBe(200);
    expect(unsubscribeContactFromLink).toHaveBeenCalledWith(
      "campaign-123",
      secretHash,
    );
    expect(logger.warn).not.toHaveBeenCalled();
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain(secretHash);
  });

  it("logs only presence and origin metadata for a malformed link", async () => {
    const secretHash = "unsubscribe-secret-token";
    const response = await POST(
      new Request(
        `http://localhost/api/unsubscribe-oneclick?hash=${secretHash}`,
        { method: "POST" },
      ) as never,
    );

    expect(response.status).toBe(400);
    expect(logger.warn).toHaveBeenCalledOnce();
    const [context] = logger.warn.mock.calls[0] as [Record<string, unknown>];
    expect(context).toEqual({
      hasId: false,
      hasHash: true,
      protocol: "http:",
      host: "localhost",
    });
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain(secretHash);
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain("?hash=");
  });

  it("sanitizes an exception before logging it", async () => {
    const secretHash = "secret-value";
    unsubscribeContactFromLink.mockRejectedValueOnce(
      new Error(`failed for token=${secretHash}`),
    );

    const response = await POST(
      new Request(
        `http://localhost/api/unsubscribe-oneclick?id=campaign-123&hash=${secretHash}`,
        { method: "POST" },
      ) as never,
    );

    expect(response.status).toBe(500);
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain(secretHash);
    expect(JSON.stringify(logger.error.mock.calls)).toContain("[REDACTED]");
  });
});
