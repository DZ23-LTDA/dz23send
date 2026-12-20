import dns from "dns";
import {
  buildOwnedDnsRecords,
  detectOwnedDnsDrift,
  type OwnedDnsConfig,
  type OwnedDnsRecord,
} from "./owned-dns-records";

export type OwnedDnsResolver = {
  resolveTxt(name: string): Promise<string[][]>;
  resolveMx(
    name: string,
  ): Promise<Array<{ exchange: string; priority: number }>>;
};

const defaultResolver: OwnedDnsResolver = {
  resolveTxt: (name) =>
    new Promise((resolve, reject) => {
      dns.resolveTxt(name, (error, records) => {
        if (error) reject(error);
        else resolve(records);
      });
    }),
  resolveMx: (name) =>
    new Promise((resolve, reject) => {
      if (typeof dns.resolveMx !== "function") {
        reject(new Error("DNS MX resolver is unavailable"));
        return;
      }
      dns.resolveMx(name, (error, records) => {
        if (error) reject(error);
        else resolve(records);
      });
    }),
};

function normalizeName(name: string) {
  return name.trim().toLowerCase().replace(/\.$/, "");
}

function joinTxtChunks(chunks: string[]) {
  return chunks.join("").trim();
}

/**
 * Reads only the records required by the owned transport. Resolver errors are
 * represented as an empty observation so verification fails closed.
 */
export async function resolveOwnedDnsRecords(
  config: OwnedDnsConfig,
  resolver: OwnedDnsResolver = defaultResolver,
): Promise<OwnedDnsRecord[]> {
  const domain = normalizeName(config.domain);
  const dkimName = `${config.dkimSelector}._domainkey.${domain}`;
  const dmarcName = `_dmarc.${domain}`;
  const tlsRptName = `_smtp._tls.${domain}`;
  const returnPathName = `${normalizeName(config.returnPathSubdomain ?? "mail")}.${domain}`;
  const records: OwnedDnsRecord[] = [];

  const txtNames = [domain, dkimName, dmarcName, tlsRptName];
  for (const name of txtNames) {
    try {
      const answers = await resolver.resolveTxt(name);
      for (const chunks of answers) {
        const value = joinTxtChunks(chunks);
        if (value) records.push({ type: "TXT", name, values: [value] });
      }
    } catch {
      // Missing records are intentionally left absent; drift reports them.
    }
  }

  try {
    const answers = await resolver.resolveMx(returnPathName);
    for (const answer of answers) {
      records.push({
        type: "MX",
        name: returnPathName,
        priority: answer.priority,
        values: [normalizeName(answer.exchange)],
      });
    }
  } catch {
    // Missing MX is intentionally left absent; drift reports it.
  }

  return records;
}

export type OwnedDnsVerification = {
  verified: boolean;
  drift: ReturnType<typeof detectOwnedDnsDrift>;
  expected: OwnedDnsRecord[];
  observed: OwnedDnsRecord[];
};

export async function verifyOwnedDns(
  config: OwnedDnsConfig,
  resolver: OwnedDnsResolver = defaultResolver,
): Promise<OwnedDnsVerification> {
  const expected = buildOwnedDnsRecords(config);
  const observed = await resolveOwnedDnsRecords(config, resolver);
  const drift = detectOwnedDnsDrift(expected, observed);
  return { verified: drift.length === 0, drift, expected, observed };
}
