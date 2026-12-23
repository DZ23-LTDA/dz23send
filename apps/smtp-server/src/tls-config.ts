export function assertTlsConfiguration(
  requireTls: boolean,
  key: Buffer | undefined,
  cert: Buffer | undefined,
): void {
  if (requireTls && (!key || !cert)) {
    throw new Error(
      "DZ23_SMTP_REQUIRE_TLS=true requires DZ23_SMTP_TLS_KEY_PATH and DZ23_SMTP_TLS_CERT_PATH",
    );
  }
}
