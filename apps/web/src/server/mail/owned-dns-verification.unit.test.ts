import { describe, expect, it } from "vitest";
import { verifyOwnedDns } from "./owned-dns-verification";

const config = {
  domain: "example.test",
  verificationToken: "token-123",
  dkimSelector: "dz23",
  dkimPublicKey: "PUBLICKEY0123456",
  mxHostname: "mail.example.test",
  spfInclude: "unused.example.test",
  spfValue: "v=spf1 a:mail.example.test mx ~all",
};

function resolverFor(
  records: Record<string, string[][]>,
  mx = [{ exchange: "mail.example.test.", priority: 10 }],
) {
  return {
    resolveTxt: async (name: string) => records[name] ?? [],
    resolveMx: async () => mx,
  };
}

describe("owned DNS verification", () => {
  it("joins TXT chunks and verifies the complete owned record set", async () => {
    const result = await verifyOwnedDns(
      config,
      resolverFor({
        "example.test": [
          ["dz23-domain-verification=", "token-123"],
          ["v=spf1 a:mail.example.test mx ~all"],
        ],
        "dz23._domainkey.example.test": [
          ["v=DKIM1; k=rsa; p=PUBLICKEY0123456"],
        ],
        "_dmarc.example.test": [["v=DMARC1; p=none; pct=100"]],
        "_smtp._tls.example.test": [
          ["v=TLSRPTv1; rua=mailto:tlsrpt@example.test"],
        ],
      }),
    );

    expect(result.verified).toBe(true);
    expect(result.drift).toEqual([]);
  });

  it("fails closed and identifies drift when a record is missing or changed", async () => {
    const result = await verifyOwnedDns(
      config,
      resolverFor(
        {
          "example.test": [["dz23-domain-verification=wrong"]],
          "dz23._domainkey.example.test": [
            ["v=DKIM1; k=rsa; p=PUBLICKEY0123456"],
          ],
        },
        [],
      ),
    );

    expect(result.verified).toBe(false);
    expect(result.drift.map((item) => item.kind)).toEqual(
      expect.arrayContaining(["MISMATCH", "MISSING"]),
    );
  });

  it("reports unexpected records and MX priority drift", async () => {
    const result = await verifyOwnedDns(
      config,
      resolverFor(
        {
          "example.test": [
            ["dz23-domain-verification=token-123"],
            ["v=spf1 a:mail.example.test mx ~all"],
            ["unexpected=record"],
          ],
          "dz23._domainkey.example.test": [
            ["v=DKIM1; k=rsa; p=PUBLICKEY0123456"],
          ],
          "_dmarc.example.test": [["v=DMARC1; p=none; pct=100"]],
          "_smtp._tls.example.test": [
            ["v=TLSRPTv1; rua=mailto:tlsrpt@example.test"],
          ],
        },
        [{ exchange: "mail.example.test.", priority: 20 }],
      ),
    );

    expect(result.verified).toBe(false);
    expect(result.drift.map((item) => item.kind)).toEqual(
      expect.arrayContaining(["UNEXPECTED", "MISSING"]),
    );
  });

  it("fails closed when the resolver cannot answer", async () => {
    const result = await verifyOwnedDns(config, {
      resolveTxt: async () => {
        throw new Error("resolver unavailable");
      },
      resolveMx: async () => {
        throw new Error("resolver unavailable");
      },
    });

    expect(result.verified).toBe(false);
    expect(result.drift.every((item) => item.kind === "MISSING")).toBe(true);
  });
});
