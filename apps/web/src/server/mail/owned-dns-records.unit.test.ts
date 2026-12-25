import { describe, expect, it } from "vitest";
import { buildOwnedDnsRecords, detectOwnedDnsDrift } from "./owned-dns-records";

const config = {
  domain: "Example.test.",
  verificationToken: "token-123",
  dkimSelector: "dz23",
  dkimPublicKey: "PUBLICKEY0123456",
  mxHostname: "mx.dz23.test.",
  spfInclude: "spf.dz23.test.",
};

describe("owned DNS records", () => {
  it("generates verification, DKIM, SPF, return-path, DMARC and TLS-RPT records", () => {
    const records = buildOwnedDnsRecords(config);
    expect(records).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "TXT",
          name: "example.test",
          values: ["dz23-domain-verification=token-123"],
        }),
        expect.objectContaining({
          type: "TXT",
          name: "dz23._domainkey.example.test",
        }),
        expect.objectContaining({ type: "TXT", name: "_dmarc.example.test" }),
        expect.objectContaining({
          type: "TXT",
          name: "_smtp._tls.example.test",
          values: ["v=TLSRPTv1; rua=mailto:tlsrpt@example.test"],
        }),
        expect.objectContaining({
          type: "MX",
          name: "mail.example.test",
          priority: 10,
        }),
      ]),
    );
    expect(
      records
        .filter(
          (record) => record.type === "TXT" && record.name === "example.test",
        )
        .flatMap((record) => record.values),
    ).toContain("v=spf1 include:spf.dz23.test ~all");
  });

  it("reports missing, changed and unexpected DNS records", () => {
    const expected = buildOwnedDnsRecords(config);
    const observed = expected.filter(
      (record) => !record.name.startsWith("_dmarc"),
    );
    observed[0] = { ...observed[0]!, values: ["wrong-value"] };
    observed.push({
      type: "TXT",
      name: "rogue.example.test",
      values: ["unexpected"],
    });
    expect(
      detectOwnedDnsDrift(expected, observed)
        .map((item) => item.kind)
        .sort(),
    ).toEqual(["MISMATCH", "MISSING", "UNEXPECTED"].sort());
  });

  it("fails closed for invalid selectors and missing key material", () => {
    expect(() =>
      buildOwnedDnsRecords({ ...config, dkimSelector: "bad selector" }),
    ).toThrow("Invalid DNS selector");
    expect(() =>
      buildOwnedDnsRecords({ ...config, dkimPublicKey: "" }),
    ).toThrow("DKIM material");
    expect(() =>
      buildOwnedDnsRecords({
        ...config,
        tlsRptRua: "https://reports.example.test",
      }),
    ).toThrow("TLS-RPT");
  });

  it("rejects control characters and invalid DNS names before rendering TXT/MX", () => {
    expect(() =>
      buildOwnedDnsRecords({ ...config, domain: "example.test\r\nTXT" }),
    ).toThrow("Invalid DNS domain");
    expect(() =>
      buildOwnedDnsRecords({ ...config, mxHostname: "-mx.example.test" }),
    ).toThrow("Invalid DNS MX hostname");
    expect(() =>
      buildOwnedDnsRecords({ ...config, spfInclude: "spf.example\ntest" }),
    ).toThrow("Invalid DNS SPF include");
    expect(() =>
      buildOwnedDnsRecords({ ...config, verificationToken: "token\r\nx" }),
    ).toThrow("DNS verification and DKIM material");
    expect(() =>
      buildOwnedDnsRecords({ ...config, dkimPublicKey: "not a key" }),
    ).toThrow("DNS verification and DKIM material");
    expect(() =>
      buildOwnedDnsRecords({ ...config, spfValue: "v=spf1 ~all\r\nTXT" }),
    ).toThrow("Invalid DNS SPF value");
  });

  it("accepts an explicit tenant-controlled TLS-RPT mailbox", () => {
    expect(
      buildOwnedDnsRecords({
        ...config,
        tlsRptRua: "mailto:security@example.test",
      }),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "_smtp._tls.example.test",
          values: ["v=TLSRPTv1; rua=mailto:security@example.test"],
        }),
      ]),
    );
  });
});
