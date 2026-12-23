import { describe, expect, it } from "vitest";
import { assertTlsConfiguration } from "./tls-config";

describe("SMTP TLS configuration", () => {
  it("fails closed when production TLS is required without both certificates", () => {
    expect(() =>
      assertTlsConfiguration(true, Buffer.from("key"), undefined),
    ).toThrow(
      "DZ23_SMTP_REQUIRE_TLS=true requires DZ23_SMTP_TLS_KEY_PATH and DZ23_SMTP_TLS_CERT_PATH",
    );
    expect(() =>
      assertTlsConfiguration(true, undefined, Buffer.from("cert")),
    ).toThrow(
      "DZ23_SMTP_REQUIRE_TLS=true requires DZ23_SMTP_TLS_KEY_PATH and DZ23_SMTP_TLS_CERT_PATH",
    );
  });

  it("accepts a complete certificate pair and does not constrain local non-TLS fixtures", () => {
    expect(() =>
      assertTlsConfiguration(true, Buffer.from("key"), Buffer.from("cert")),
    ).not.toThrow();
    expect(() =>
      assertTlsConfiguration(false, undefined, undefined),
    ).not.toThrow();
  });
});
