import { describe, expect, it, vi } from "vitest";

const {
  mockFindMany,
  mockDestinationFindMany,
  mockTransaction,
  mockAliasCreate,
  mockAliasDestinationCreateMany,
  mockRoutingRuleCreateMany,
  mockFindUniqueOrThrow,
} = vi.hoisted(() => ({
  mockFindMany: vi.fn(),
  mockDestinationFindMany: vi.fn(),
  mockTransaction: vi.fn(),
  mockAliasCreate: vi.fn(),
  mockAliasDestinationCreateMany: vi.fn(),
  mockRoutingRuleCreateMany: vi.fn(),
  mockFindUniqueOrThrow: vi.fn(),
}));

vi.mock("~/server/db", () => ({
  db: {
    alias: { findMany: mockFindMany },
    forwardingDestination: { findMany: mockDestinationFindMany },
    $transaction: mockTransaction,
  },
}));

import { createAlias, listAliases } from "./alias-service";

describe("alias service public DTO boundary", () => {
  it("selects only forwarding-safe destination fields", async () => {
    mockFindMany.mockResolvedValue([]);

    await expect(listAliases(42)).resolves.toEqual([]);

    expect(mockFindMany).toHaveBeenCalledWith({
      where: { teamId: 42 },
      select: {
        id: true,
        address: true,
        enabled: true,
        createdAt: true,
        updatedAt: true,
        destinations: {
          select: {
            destination: {
              select: {
                id: true,
                email: true,
                verifiedAt: true,
                createdAt: true,
              },
            },
          },
        },
      },
      orderBy: { address: "asc" },
    });
  });

  it("does not use a broad destination include after creating an alias", async () => {
    mockDestinationFindMany.mockResolvedValue([{ id: "dest_1" }]);
    mockAliasCreate.mockResolvedValue({ id: "alias_1" });
    mockFindUniqueOrThrow.mockResolvedValue({
      id: "alias_1",
      address: "alias@example.test",
      enabled: true,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      destinations: [],
    });
    mockTransaction.mockImplementation(async (callback) =>
      callback({
        alias: {
          create: mockAliasCreate,
          findUniqueOrThrow: mockFindUniqueOrThrow,
        },
        aliasDestination: { createMany: mockAliasDestinationCreateMany },
        routingRule: { createMany: mockRoutingRuleCreateMany },
      }),
    );

    await expect(
      createAlias(42, "Alias@Example.test", ["dest_1"]),
    ).resolves.toMatchObject({ id: "alias_1" });

    expect(mockFindUniqueOrThrow).toHaveBeenCalledWith({
      where: { id: "alias_1" },
      select: {
        id: true,
        address: true,
        enabled: true,
        createdAt: true,
        updatedAt: true,
        destinations: {
          select: {
            destination: {
              select: {
                id: true,
                email: true,
                verifiedAt: true,
                createdAt: true,
              },
            },
          },
        },
      },
    });
  });
});
