export type OwnedDnsRecordType = "TXT" | "MX";

export type OwnedDnsRecord = {
  type: OwnedDnsRecordType;
  name: string;
  values: string[];
  priority?: number;
};

export type OwnedDnsConfig = {
  domain: string;
  verificationToken: string;
  dkimSelector: string;
  dkimPublicKey: string;
  returnPathSubdomain?: string;
  mxHostname: string;
  spfInclude: string;
  /** Full SPF value for deployments that authorize by A/MX instead of include. */
  spfValue?: string;
  dmarcPolicy?: "none" | "quarantine" | "reject";
  /** RFC 8460 reporting URI. Defaults to the tenant's own TLS-RPT mailbox. */
  tlsRptRua?: string;
};

export type OwnedDnsDrift = {
  key: string;
  kind: "MISSING" | "UNEXPECTED" | "MISMATCH";
  expected?: OwnedDnsRecord;
  observed?: OwnedDnsRecord;
};

function normalizeName(name: string) {
  return name.trim().toLowerCase().replace(/\.$/, "");
}

function normalizeValue(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

function assertLabel(value: string, name: string) {
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(value)) {
    throw new Error(`Invalid DNS ${name}`);
  }
}

export function buildOwnedDnsRecords(config: OwnedDnsConfig): OwnedDnsRecord[] {
  const domain = normalizeName(config.domain);
  if (!domain || domain.includes(" ") || !domain.includes(".")) {
    throw new Error("Invalid DNS domain");
  }
  assertLabel(config.dkimSelector, "selector");
  const returnPathSubdomain = normalizeName(
    config.returnPathSubdomain ?? "mail",
  );
  assertLabel(returnPathSubdomain, "return-path subdomain");
  if (!config.verificationToken.trim() || !config.dkimPublicKey.trim()) {
    throw new Error("DNS verification and DKIM material are required");
  }
  const policy = config.dmarcPolicy ?? "none";

  const spfValue =
    config.spfValue?.trim() ||
    `v=spf1 include:${normalizeName(config.spfInclude)} ~all`;
  if (!spfValue.toLowerCase().startsWith("v=spf1 ")) {
    throw new Error("Invalid DNS SPF value");
  }
  const tlsRptRua = config.tlsRptRua?.trim() || `mailto:tlsrpt@${domain}`;
  if (!/^mailto:[^\s@]+@[^\s@]+$/i.test(tlsRptRua)) {
    throw new Error("Invalid DNS TLS-RPT reporting URI");
  }

  return [
    {
      type: "TXT",
      name: domain,
      values: [`dz23-domain-verification=${config.verificationToken.trim()}`],
    },
    {
      type: "TXT",
      name: `${config.dkimSelector}._domainkey.${domain}`,
      values: [`v=DKIM1; k=rsa; p=${config.dkimPublicKey.trim()}`],
    },
    {
      type: "TXT",
      name: domain,
      values: [spfValue],
    },
    {
      type: "MX",
      name: `${returnPathSubdomain}.${domain}`,
      priority: 10,
      values: [normalizeName(config.mxHostname)],
    },
    {
      type: "TXT",
      name: `_dmarc.${domain}`,
      values: [`v=DMARC1; p=${policy}; pct=100`],
    },
    {
      type: "TXT",
      name: `_smtp._tls.${domain}`,
      values: [`v=TLSRPTv1; rua=${tlsRptRua}`],
    },
  ];
}

function recordKey(record: OwnedDnsRecord) {
  return `${record.type}:${normalizeName(record.name)}:${record.priority ?? ""}`;
}

function canonicalRecord(record: OwnedDnsRecord): OwnedDnsRecord {
  return {
    ...record,
    name: normalizeName(record.name),
    values: record.values.map(normalizeValue).sort(),
  };
}

function indexRecords(records: OwnedDnsRecord[]) {
  const indexed = new Map<string, OwnedDnsRecord>();
  for (const record of records) {
    const canonical = canonicalRecord(record);
    const key = recordKey(canonical);
    const previous = indexed.get(key);
    indexed.set(
      key,
      previous
        ? {
            ...previous,
            values: [
              ...new Set([...previous.values, ...canonical.values]),
            ].sort(),
          }
        : canonical,
    );
  }
  return indexed;
}

export function detectOwnedDnsDrift(
  expectedRecords: OwnedDnsRecord[],
  observedRecords: OwnedDnsRecord[],
): OwnedDnsDrift[] {
  const expected = indexRecords(expectedRecords);
  const observed = indexRecords(observedRecords);
  const drift: OwnedDnsDrift[] = [];

  for (const [key, expectedRecord] of expected) {
    const observedRecord = observed.get(key);
    if (!observedRecord) {
      drift.push({ key, kind: "MISSING", expected: expectedRecord });
    } else if (
      JSON.stringify(expectedRecord) !== JSON.stringify(observedRecord)
    ) {
      drift.push({
        key,
        kind: "MISMATCH",
        expected: expectedRecord,
        observed: observedRecord,
      });
    }
  }
  for (const [key, observedRecord] of observed) {
    if (!expected.has(key))
      drift.push({ key, kind: "UNEXPECTED", observed: observedRecord });
  }
  return drift.sort((left, right) => left.key.localeCompare(right.key));
}
