import { describe, expect, it, vi } from "vitest";

import { provisionMissingMailRoleboxes } from "./mail-role-provisioning";

describe("provisionMissingMailRoleboxes", () => {
  it("creates missing roles per tenant and is idempotent for existing roles", async () => {
    const createMailbox = vi.fn().mockResolvedValue({ id: "mailbox-1" });
    const result = await provisionMissingMailRoleboxes(
      {
        domain: {
          findMany: vi.fn().mockResolvedValue([
            { teamId: 7, name: "Example.test" },
            { teamId: 8, name: "other.test" },
          ]),
        },
        mailbox: {
          findMany: vi
            .fn()
            .mockResolvedValue([
              { address: "postmaster@example.test" },
              { address: "abuse@example.test" },
            ]),
        },
      } as never,
      createMailbox,
    );

    expect(result).toEqual({ domainCount: 2, created: 4, failures: 0 });
    expect(createMailbox).toHaveBeenCalledTimes(4);
    expect(createMailbox).toHaveBeenCalledWith(
      expect.objectContaining({ teamId: 7, address: "tlsrpt@example.test" }),
    );
    expect(createMailbox).toHaveBeenCalledWith(
      expect.objectContaining({ teamId: 8, address: "postmaster@other.test" }),
    );
  });

  it("continues other roles and reports failures instead of hiding them", async () => {
    const createMailbox = vi
      .fn()
      .mockRejectedValueOnce(new Error("store unavailable"))
      .mockResolvedValue({ id: "mailbox-1" });

    const result = await provisionMissingMailRoleboxes(
      {
        domain: {
          findMany: vi
            .fn()
            .mockResolvedValue([{ teamId: 7, name: "example.test" }]),
        },
        mailbox: { findMany: vi.fn().mockResolvedValue([]) },
      } as never,
      createMailbox,
    );

    expect(result).toEqual({ domainCount: 1, created: 2, failures: 1 });
    expect(createMailbox).toHaveBeenCalledTimes(3);
  });
});
