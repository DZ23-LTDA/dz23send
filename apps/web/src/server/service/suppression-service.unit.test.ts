import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDb } = vi.hoisted(() => ({
  mockDb: {
    suppressionList: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

vi.mock("~/server/db", () => ({ db: mockDb }));
vi.mock("~/server/logger/log", () => ({
  logger: { error: vi.fn(), info: vi.fn(), debug: vi.fn(), warn: vi.fn() },
}));
vi.mock("~/server/aws/ses", () => ({
  deleteFromSesSuppressionList: vi.fn(),
}));

import { SuppressionService } from "./suppression-service";

describe("SuppressionService fail-closed policy", () => {
  beforeEach(() => vi.resetAllMocks());

  it("does not turn a single lookup failure into permission to send", async () => {
    mockDb.suppressionList.findUnique.mockRejectedValue(new Error("db down"));

    await expect(
      SuppressionService.isEmailSuppressed("person@example.test", 7),
    ).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      message:
        "Suppression service unavailable; sending is temporarily blocked",
    });
  });

  it("aborts batch policy evaluation before a send can continue", async () => {
    mockDb.suppressionList.findMany.mockRejectedValue(new Error("db down"));

    await expect(
      SuppressionService.checkMultipleEmails(
        ["to@example.test", "cc@example.test"],
        7,
      ),
    ).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
    });
  });
});
