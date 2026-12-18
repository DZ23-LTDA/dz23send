import { beforeEach, describe, expect, it, vi } from "vitest";

const findFirst = vi.hoisted(() => vi.fn());
const update = vi.hoisted(() => vi.fn());
const updateMany = vi.hoisted(() => vi.fn());
const deleteMany = vi.hoisted(() => vi.fn());
const verifySecureHash = vi.hoisted(() => vi.fn());

vi.mock("~/server/db", () => ({
  db: {
    forwardingDestination: { findFirst, update, updateMany, deleteMany },
  },
}));
vi.mock("~/server/crypto", () => ({
  createSecureHash: vi.fn(),
  verifySecureHash,
}));
vi.mock("~/server/mail/owned-smtp", () => ({ sendOwnedSmtpEmail: vi.fn() }));
vi.mock("~/env", () => ({ env: { NODE_ENV: "test", FROM_EMAIL: undefined } }));

describe("forwarding destination verification lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateMany.mockResolvedValue({ count: 1 });
    deleteMany.mockResolvedValue({ count: 1 });
  });

  it("verifies a live token once and clears the reusable credential", async () => {
    findFirst.mockResolvedValue({
      id: "destination-1",
      email: "destination@example.test",
      verificationTokenHash: "hash",
      verificationTokenExpiresAt: new Date(Date.now() + 60_000),
    });
    verifySecureHash.mockResolvedValue(true);
    update.mockResolvedValue({
      id: "destination-1",
      email: "destination@example.test",
      verifiedAt: new Date(),
    });
    const { verifyForwardingDestination } = await import("./alias-service");

    await expect(
      verifyForwardingDestination(7, "destination-1", "token"),
    ).resolves.toMatchObject({
      id: "destination-1",
      email: "destination@example.test",
    });
    expect(findFirst).toHaveBeenCalledWith({
      where: { id: "destination-1", teamId: 7 },
    });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "destination-1" },
        data: {
          verifiedAt: expect.any(Date),
          verificationTokenHash: null,
          verificationTokenExpiresAt: null,
        },
      }),
    );
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "destination-1",
          teamId: 7,
          verifiedAt: null,
          verificationTokenHash: "hash",
          verificationTokenExpiresAt: { gt: expect.any(Date) },
        }),
      }),
    );
  });

  it("rejects a concurrent second consumption of the same token", async () => {
    findFirst.mockResolvedValue({
      id: "destination-race",
      email: "destination@example.test",
      verificationTokenHash: "hash",
      verificationTokenExpiresAt: new Date(Date.now() + 60_000),
    });
    verifySecureHash.mockResolvedValue(true);
    updateMany.mockResolvedValue({ count: 0 });
    const { verifyForwardingDestination } = await import("./alias-service");

    await expect(
      verifyForwardingDestination(7, "destination-race", "token"),
    ).rejects.toThrow("INVALID_DESTINATION_VERIFICATION");
    expect(update).not.toHaveBeenCalled();
  });

  it("rejects expired or invalid tokens without mutating the destination", async () => {
    findFirst.mockResolvedValue({
      id: "destination-2",
      email: "destination@example.test",
      verificationTokenHash: "hash",
      verificationTokenExpiresAt: new Date(Date.now() - 1),
    });
    const { verifyForwardingDestination } = await import("./alias-service");

    await expect(
      verifyForwardingDestination(8, "destination-2", "token"),
    ).rejects.toThrow("INVALID_DESTINATION_VERIFICATION");
    expect(verifySecureHash).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it("rotates only pending destinations and revokes within the tenant", async () => {
    findFirst
      .mockResolvedValueOnce({
        id: "destination-3",
        email: "pending@example.test",
        verifiedAt: null,
      })
      .mockResolvedValueOnce({
        id: "destination-4",
        email: "verified@example.test",
        verifiedAt: new Date(),
      });
    update.mockResolvedValue({
      id: "destination-3",
      email: "pending@example.test",
      verifiedAt: null,
      createdAt: new Date(),
    });
    const {
      revokeForwardingDestination,
      rotateForwardingDestinationVerification,
    } = await import("./alias-service");

    await expect(
      rotateForwardingDestinationVerification(9, "destination-3"),
    ).resolves.toMatchObject({
      destination: { id: "destination-3" },
      verificationToken: expect.any(String),
    });
    await expect(
      rotateForwardingDestinationVerification(9, "destination-4"),
    ).rejects.toThrow("DESTINATION_ALREADY_VERIFIED");
    await expect(
      revokeForwardingDestination(9, "destination-3"),
    ).resolves.toBeUndefined();
    expect(deleteMany).toHaveBeenCalledWith({
      where: { id: "destination-3", teamId: 9 },
    });
  });
});
