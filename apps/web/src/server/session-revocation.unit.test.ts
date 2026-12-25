import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockDeleteMany } = vi.hoisted(() => ({
  mockDeleteMany: vi.fn(),
}));

vi.mock("~/server/db", () => ({
  db: { session: { deleteMany: mockDeleteMany } },
}));

import { revokeUserSessions } from "~/server/session-revocation";

describe("session revocation security boundary", () => {
  beforeEach(() => mockDeleteMany.mockReset());

  it("deletes every persisted session for the changed identity", async () => {
    mockDeleteMany.mockResolvedValue({ count: 2 });

    await expect(revokeUserSessions(42)).resolves.toEqual({ count: 2 });
    expect(mockDeleteMany).toHaveBeenCalledOnce();
    expect(mockDeleteMany).toHaveBeenCalledWith({ where: { userId: 42 } });
  });
});
