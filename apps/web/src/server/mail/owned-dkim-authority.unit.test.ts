import { describe, expect, it } from "vitest";
import {
  activateDkimKey,
  createDkimKeyMaterial,
  dkimDnsRecord,
  rspamdDkimMapEntry,
  type DkimKeyMaterial,
  type DkimKeyStore,
} from "./owned-dkim-authority";

function store(initial: DkimKeyMaterial[] = []) {
  const keys = [...initial];
  const adapter: DkimKeyStore = {
    async save(key) {
      keys.push(key);
    },
    async listActive(tenantId, domain) {
      return keys.filter(
        (key) =>
          key.tenantId === tenantId &&
          key.domain === domain &&
          key.state === "ACTIVE",
      );
    },
  };
  return { adapter, keys };
}

describe("owned DKIM authority", () => {
  it("generates a 2048-bit key and a DNS record without exposing private material", () => {
    const key = createDkimKeyMaterial({
      tenantId: 7,
      domain: "Mail.Example.test.",
      now: new Date("2026-12-13T00:00:00.000Z"),
    });

    expect(key.domain).toBe("mail.example.test");
    expect(key.privateKeyPem).toContain("BEGIN PRIVATE KEY");
    expect(key.publicKeyBase64).not.toContain("PRIVATE");
    expect(dkimDnsRecord(key)).toEqual({
      name: "dz23._domainkey.mail.example.test",
      type: "TXT",
      value: expect.stringMatching(/^v=DKIM1; k=rsa; p=[A-Za-z0-9+/=]+$/),
    });
  });

  it("keeps Rspamd map paths tenant-scoped and refuses pending keys", () => {
    const key = createDkimKeyMaterial({ tenantId: 7, domain: "example.test" });
    expect(() => rspamdDkimMapEntry(key)).toThrow("active");
    expect(
      rspamdDkimMapEntry({ ...key, state: "ACTIVE" }),
    ).toMatchObject({
      selector: "dz23",
      domain: "example.test",
      privateKeyPath: "/var/lib/rspamd/dkim/7/example.test.dz23.key",
    });
  });

  it("does not allow a selector collision across active keys in one tenant/domain", async () => {
    const first = createDkimKeyMaterial({ tenantId: 7, domain: "example.test" });
    const { adapter, keys } = store();
    await activateDkimKey(adapter, first);
    expect(keys[0]?.state).toBe("ACTIVE");

    const second = createDkimKeyMaterial({
      tenantId: 7,
      domain: "example.test",
      selector: "dz23",
      version: 2,
    });
    await expect(activateDkimKey(adapter, second)).rejects.toThrow(
      "already active",
    );
  });

  it("isolates equal domains across tenants", async () => {
    const { adapter, keys } = store();
    await activateDkimKey(
      adapter,
      createDkimKeyMaterial({ tenantId: 7, domain: "example.test" }),
    );
    await activateDkimKey(
      adapter,
      createDkimKeyMaterial({ tenantId: 8, domain: "example.test" }),
    );
    expect(keys).toHaveLength(2);
    expect(keys.map((key) => key.tenantId)).toEqual([7, 8]);
  });

  it("rejects invalid domains, selectors, tenants, and weak keys", () => {
    expect(() =>
      createDkimKeyMaterial({ tenantId: 0, domain: "example.test" }),
    ).toThrow("tenant");
    expect(() =>
      createDkimKeyMaterial({ tenantId: 7, domain: "not a domain" }),
    ).toThrow("domain");
    expect(() =>
      createDkimKeyMaterial({
        tenantId: 7,
        domain: "example.test",
        selector: "bad selector",
      }),
    ).toThrow("selector");
    expect(() =>
      createDkimKeyMaterial({
        tenantId: 7,
        domain: "example.test",
        modulusLength: 1024,
      }),
    ).toThrow("2048");
  });
});
