import dns from "dns";
import util from "util";
import * as tldts from "tldts";
import * as ses from "~/server/aws/ses";
import { db } from "~/server/db";
import { env } from "~/env";
import { renderDomainVerificationStatusEmail } from "~/server/email-templates";
import { logger } from "~/server/logger/log";
import { sendMail } from "~/server/mailer";
import { getRedis, redisKey } from "~/server/redis";
import { SesSettingsService } from "./ses-settings-service";
import { UnsendApiError } from "../public-api/api-error";
import { ApiKey, DomainStatus, type Domain } from "@prisma/client";
import {
  type DomainPayload,
  type DomainWebhookEventType,
} from "@usesend/lib/src/webhook/webhook-events";
import { LimitService } from "./limit-service";
import { withPlanLimitLock } from "./plan-limit-lock";
import type { DomainDnsRecord } from "~/types/domain";
import { parseFromAddress } from "~/server/utils/from-address";
import { WebhookService } from "./webhook-service";
import { provisionOwnedDomainDkim } from "~/server/mail/owned-domain-provisioning";
import { buildOwnedDnsRecords } from "~/server/mail/owned-dns-records";
import { verifyOwnedDns } from "~/server/mail/owned-dns-verification";

const DOMAIN_STATUS_VALUES = new Set(Object.values(DomainStatus));
export const DOMAIN_UNVERIFIED_RECHECK_MS = 6 * 60 * 60 * 1000;
export const DOMAIN_VERIFIED_RECHECK_MS = 30 * 24 * 60 * 60 * 1000;
const VERIFIED_DOMAIN_STATUSES = new Set<DomainStatus>([DomainStatus.SUCCESS]);

const OWNED_DNS_READY_STATUSES = new Set<DomainStatus>([DomainStatus.SUCCESS]);

type DomainVerificationState = {
  hasEverVerified: boolean;
  lastCheckedAt: Date | null;
  lastNotifiedStatus: DomainStatus | null;
};

type DomainWithDnsRecords = Domain & { dnsRecords: DomainDnsRecord[] };

type DomainVerificationRefreshResult = DomainWithDnsRecords & {
  verificationError: string | null;
  lastCheckedTime: string | null;
  previousStatus: DomainStatus;
  statusChanged: boolean;
  hasEverVerified: boolean;
};

function parseDomainStatus(status?: string | null): DomainStatus {
  if (!status) {
    return DomainStatus.NOT_STARTED;
  }

  const normalized = status.toUpperCase();

  if (DOMAIN_STATUS_VALUES.has(normalized as DomainStatus)) {
    return normalized as DomainStatus;
  }

  return DomainStatus.NOT_STARTED;
}

/**
 * Owned SMTP is allowed to originate mail only after the sender domain has
 * current evidence for all three authentication controls.  `Domain.status`
 * alone is not sufficient because it is a legacy aggregate and can remain
 * successful while an individual DNS record has drifted.
 */
function isOwnedSmtpDomain(
  domain: Pick<Domain, "verificationToken" | "dkimSelector">,
) {
  return (
    env.DZ23_MAIL_TRANSPORT === "smtp" &&
    (domain.verificationToken != null || domain.dkimSelector === "dz23")
  );
}

export function assertSenderDomainAuthenticationReady(
  domain: Pick<
    Domain,
    | "name"
    | "status"
    | "verificationToken"
    | "dkimSelector"
    | "spfDetails"
    | "dkimStatus"
    | "dmarcAdded"
  >,
) {
  if (!isOwnedSmtpDomain(domain)) return;

  const missing: string[] = [];
  if (!OWNED_DNS_READY_STATUSES.has(parseDomainStatus(domain.spfDetails))) {
    missing.push("SPF");
  }
  if (!OWNED_DNS_READY_STATUSES.has(parseDomainStatus(domain.dkimStatus))) {
    missing.push("DKIM");
  }
  if (!domain.dmarcAdded) missing.push("DMARC");

  if (missing.length > 0) {
    throw new UnsendApiError({
      code: "BAD_REQUEST",
      message: `Domain: ${domain.name} cannot send until ${missing.join(
        ", ",
      )} DNS authentication is verified`,
    });
  }
}

function buildDnsRecords(domain: Domain): DomainDnsRecord[] {
  const isOwnedDomain =
    env.DZ23_MAIL_TRANSPORT === "smtp" &&
    (domain.verificationToken != null || domain.dkimSelector === "dz23");
  if (isOwnedDomain) {
    const records = buildOwnedDnsRecords({
      domain: domain.name,
      verificationToken: domain.verificationToken ?? "",
      dkimSelector: domain.dkimSelector ?? "dz23",
      dkimPublicKey: domain.publicKey,
      mxHostname: `mail.${domain.name}`,
      spfInclude: domain.name,
      spfValue: `v=spf1 a:mail.${domain.name} mx ~all`,
    });

    return records.map((record) => ({
      type: record.type,
      name: record.name,
      value: record.values.join(" "),
      ttl: "Auto",
      priority: record.priority?.toString() ?? null,
      status: record.name.includes("_domainkey")
        ? parseDomainStatus(domain.dkimStatus)
        : record.name === `_dmarc.${domain.name}`
          ? domain.dmarcAdded
            ? DomainStatus.SUCCESS
            : DomainStatus.NOT_STARTED
          : parseDomainStatus(domain.spfDetails),
      recommended: record.name === `_dmarc.${domain.name}`,
    }));
  }

  const subdomainSuffix = domain.subdomain ? `.${domain.subdomain}` : "";
  const mailDomain = `mail${subdomainSuffix}`;
  const dkimSelector = domain.dkimSelector ?? "usesend";

  const spfStatus = parseDomainStatus(domain.spfDetails);
  const dkimStatus = parseDomainStatus(domain.dkimStatus);
  const dmarcStatus = domain.dmarcAdded
    ? DomainStatus.SUCCESS
    : DomainStatus.NOT_STARTED;
  return [
    {
      type: "MX",
      name: mailDomain,
      value: `feedback-smtp.${domain.region}.amazonses.com`,
      ttl: "Auto",
      priority: "10",
      status: spfStatus,
    },
    {
      type: "TXT",
      name: `${dkimSelector}._domainkey${subdomainSuffix}`,
      value: `p=${domain.publicKey}`,
      ttl: "Auto",
      status: dkimStatus,
    },
    {
      type: "TXT",
      name: mailDomain,
      value: "v=spf1 include:amazonses.com ~all",
      ttl: "Auto",
      status: spfStatus,
    },
    {
      type: "TXT",
      name: "_dmarc",
      value: "v=DMARC1; p=none;",
      ttl: "Auto",
      status: dmarcStatus,
      recommended: true,
    },
  ];
}

function withDnsRecords<T extends Domain>(
  domain: T,
): T & { dnsRecords: DomainDnsRecord[] } {
  return {
    ...domain,
    dnsRecords: buildDnsRecords(domain),
  };
}

const dnsResolveTxt = util.promisify(dns.resolveTxt);

function getDomainVerificationKey(kind: string, domainId: number) {
  return redisKey(`domain:verification:${kind}:${domainId}`);
}

function normalizeDate(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

async function getDomainVerificationState(
  domainId: number,
): Promise<DomainVerificationState> {
  const redis = getRedis();
  const [lastCheckedValue, lastNotifiedStatusValue, hasEverVerifiedValue] =
    await redis.mget([
      getDomainVerificationKey("last-check", domainId),
      getDomainVerificationKey("last-notified-status", domainId),
      getDomainVerificationKey("has-ever-verified", domainId),
    ]);

  return {
    hasEverVerified: hasEverVerifiedValue === "1",
    lastCheckedAt: normalizeDate(lastCheckedValue),
    lastNotifiedStatus: DOMAIN_STATUS_VALUES.has(
      (lastNotifiedStatusValue ?? "") as DomainStatus,
    )
      ? (lastNotifiedStatusValue as DomainStatus)
      : null,
  };
}

async function setDomainVerificationCheckedAt(
  domainId: number,
  checkedAt: Date,
) {
  await getRedis().set(
    getDomainVerificationKey("last-check", domainId),
    checkedAt.toISOString(),
  );
}

async function markDomainEverVerified(domainId: number) {
  await getRedis().set(
    getDomainVerificationKey("has-ever-verified", domainId),
    "1",
  );
}

async function setLastNotifiedDomainStatus(
  domainId: number,
  status: DomainStatus,
) {
  await getRedis().set(
    getDomainVerificationKey("last-notified-status", domainId),
    status,
  );
}

async function reserveDomainStatusNotification(
  domainId: number,
  status: DomainStatus,
) {
  const result = await getRedis().set(
    getDomainVerificationKey(`notification-lock:${status}`, domainId),
    "1",
    "EX",
    300,
    "NX",
  );

  return result === "OK";
}

async function clearDomainVerificationState(domainId: number) {
  await getRedis().del(
    getDomainVerificationKey("last-check", domainId),
    getDomainVerificationKey("last-notified-status", domainId),
    getDomainVerificationKey("has-ever-verified", domainId),
  );
}

function shouldContinueVerifying(
  verificationStatus: DomainStatus,
  dkimStatus: string | undefined,
  spfDetails: string | undefined,
) {
  if (
    verificationStatus === DomainStatus.SUCCESS &&
    dkimStatus === DomainStatus.SUCCESS &&
    spfDetails === DomainStatus.SUCCESS
  ) {
    return false;
  }

  return verificationStatus !== DomainStatus.FAILED;
}

function shouldSendDomainStatusNotification({
  previousStatus,
  currentStatus,
  hasEverVerified,
  lastNotifiedStatus,
}: {
  previousStatus: DomainStatus;
  currentStatus: DomainStatus;
  hasEverVerified: boolean;
  lastNotifiedStatus: DomainStatus | null;
}) {
  if (lastNotifiedStatus === null && currentStatus === previousStatus) {
    return false;
  }

  if (hasEverVerified) {
    return currentStatus !== lastNotifiedStatus;
  }

  if (
    currentStatus !== DomainStatus.SUCCESS &&
    currentStatus !== DomainStatus.FAILED
  ) {
    return false;
  }

  return currentStatus !== lastNotifiedStatus;
}

async function sendDomainStatusNotification({
  domain,
  previousStatus,
}: {
  domain: Domain;
  previousStatus: DomainStatus;
}) {
  const recipients = (
    await db.teamUser.findMany({
      where: {
        teamId: domain.teamId,
      },
      include: {
        user: true,
      },
    })
  )
    .map((teamUser) => teamUser.user?.email)
    .filter((email): email is string => Boolean(email));

  if (recipients.length === 0) {
    logger.info(
      { domainId: domain.id, teamId: domain.teamId },
      "[DomainService]: Skipping domain status email because team has no recipients",
    );
    return;
  }

  const subject =
    domain.status === DomainStatus.SUCCESS
      ? `DZ23: ${domain.name} is verified`
      : previousStatus === DomainStatus.SUCCESS
        ? `DZ23: ${domain.name} verification status changed`
        : `DZ23: ${domain.name} verification failed`;

  const domainUrl = `${env.NEXTAUTH_URL}/domains/${domain.id}`;
  const html = await renderDomainVerificationStatusEmail({
    domainName: domain.name,
    currentStatus: domain.status,
    previousStatus,
    domainUrl,
  });
  const statusMessage =
    domain.status === DomainStatus.SUCCESS
      ? `Your domain ${domain.name} is now verified, and you can start sending emails.`
      : `Your domain ${domain.name} could not be verified because the DNS records are not set up correctly yet. Please review your DNS settings and try again.`;
  const textLines = [
    "Hey,",
    null,
    statusMessage,
    null,
    `Open domain settings: ${domainUrl}`,
    null,
    "Thanks,",
    "DZ23 Team",
  ].filter((value): value is string => Boolean(value));

  await Promise.all(
    recipients.map((email) =>
      sendMail(email, subject, textLines.join("\n"), html, env.FOUNDER_EMAIL),
    ),
  );
}

function buildDomainPayload(domain: Domain): DomainPayload {
  return {
    id: domain.id,
    name: domain.name,
    status: domain.status,
    region: domain.region,
    createdAt: domain.createdAt.toISOString(),
    updatedAt: domain.updatedAt.toISOString(),
    clickTracking: domain.clickTracking,
    openTracking: domain.openTracking,
    subdomain: domain.subdomain,
    sesTenantId: domain.sesTenantId,
    dkimStatus: domain.dkimStatus,
    spfDetails: domain.spfDetails,
    dmarcAdded: domain.dmarcAdded,
  };
}

/** A client that can read domains: `db` or a transaction. */
export type DomainDbClient = Pick<typeof db, "domain">;

export async function validateDomainFromEmail(
  email: string,
  teamId: number,
  client: DomainDbClient = db,
) {
  const parsedFrom = parseFromAddress(email);
  const fromDomain = parsedFrom?.domain.trim().toLowerCase();

  if (!parsedFrom || !fromDomain) {
    throw new UnsendApiError({
      code: "BAD_REQUEST",
      message: "From email is invalid",
    });
  }

  const domain = await client.domain.findFirst({
    where: { name: fromDomain, teamId },
  });

  if (!domain) {
    throw new UnsendApiError({
      code: "BAD_REQUEST",
      message: `Domain: ${fromDomain} of from email is wrong. Use the domain verified by DZ23`,
    });
  }

  if (domain.status !== "SUCCESS") {
    throw new UnsendApiError({
      code: "BAD_REQUEST",
      message: `Domain: ${fromDomain} is not verified`,
    });
  }

  // The exact parsed address is the origin that will be placed on the wire;
  // do not authorize based on display-name text or a caller-supplied domain.
  if (parsedFrom.address.split("@").at(-1)?.toLowerCase() !== domain.name) {
    throw new UnsendApiError({
      code: "BAD_REQUEST",
      message: `Domain: ${fromDomain} of from email is wrong. Use the domain verified by DZ23`,
    });
  }

  assertSenderDomainAuthenticationReady(domain);

  return domain;
}

export async function validateApiKeyDomainAccess(
  email: string,
  teamId: number,
  apiKey: Pick<ApiKey, "domainId">,
  client: DomainDbClient = db,
) {
  // First validate the domain exists and is verified
  const domain = await validateDomainFromEmail(email, teamId, client);

  // If API key has no domain restriction (domainId is null), allow all domains
  if (!apiKey.domainId) {
    return domain;
  }

  // If API key is restricted to a specific domain, check if it matches
  if (apiKey.domainId !== domain.id) {
    throw new UnsendApiError({
      code: "FORBIDDEN",
      message: `API key does not have access to domain: ${domain.name}`,
    });
  }

  return domain;
}

export async function createDomain(
  teamId: number,
  name: string,
  region: string,
  sesTenantId?: string,
) {
  return withPlanLimitLock(teamId, "domain", () =>
    createDomainUnlocked(teamId, name, region, sesTenantId),
  );
}

async function createDomainUnlocked(
  teamId: number,
  name: string,
  region: string,
  sesTenantId?: string,
) {
  const domainStr = tldts.getDomain(name);

  logger.info({ domainStr, name, region }, "Creating domain");

  if (!domainStr) {
    throw new Error("Invalid domain");
  }

  const usesOwnedTransport = env.DZ23_MAIL_TRANSPORT === "smtp";
  const ownedDkim = usesOwnedTransport
    ? provisionOwnedDomainDkim({
        teamId,
        domain: name,
        masterKey:
          env.DZ23_DKIM_MASTER_KEY ??
          (() => {
            throw new Error(
              "DZ23_DKIM_MASTER_KEY is required for owned SMTP domain provisioning",
            );
          })(),
      })
    : undefined;

  if (!usesOwnedTransport) {
    const setting = await SesSettingsService.getSetting(region);
    if (!setting) throw new Error("Ses setting not found");
  }

  const { isLimitReached, reason } =
    await LimitService.checkDomainLimit(teamId);

  if (isLimitReached) {
    throw new UnsendApiError({
      code: "FORBIDDEN",
      message: reason ?? "Domain limit reached",
    });
  }

  const subdomain = tldts.getSubdomain(name);
  const dkimSelector = ownedDkim?.selector ?? "usesend";
  const publicKey =
    ownedDkim?.publicKey ??
    (await ses.addDomain(name, region, sesTenantId, dkimSelector));

  const domain = await db.$transaction(async (tx) => {
    const created = await tx.domain.create({
      data: {
        name,
        publicKey,
        teamId,
        subdomain,
        verificationToken: ownedDkim?.verificationToken ?? null,
        region,
        sesTenantId: usesOwnedTransport ? null : sesTenantId,
        dkimSelector,
        dkimStatus: DomainStatus.NOT_STARTED,
        spfDetails: DomainStatus.NOT_STARTED,
        isVerifying: usesOwnedTransport,
      },
    });
    if (ownedDkim) {
      await tx.dkimKey.create({
        data: {
          teamId,
          domainId: created.id,
          selector: ownedDkim.selector,
          version: ownedDkim.version,
          state: "ACTIVE",
          publicKey: ownedDkim.publicKey,
          privateKeyCiphertext: ownedDkim.privateKeyCiphertext,
          activatedAt: new Date(),
        },
      });
      await tx.domainVerification.create({
        data: {
          teamId,
          domainId: created.id,
          method: "DNS_TXT",
          version: 1,
          tokenHash: ownedDkim.verificationTokenHash,
          state: "PENDING",
        },
      });
    }
    return created;
  });

  await emitDomainEvent(domain, "domain.created");

  return withDnsRecords(domain);
}

export async function getDomain(id: number, teamId: number) {
  let domain = await db.domain.findUnique({
    where: {
      id,
      teamId,
    },
  });

  if (!domain) {
    throw new UnsendApiError({
      code: "NOT_FOUND",
      message: "Domain not found",
    });
  }

  if (domain.isVerifying) {
    return refreshDomainVerification(domain);
  }

  return withDnsRecords(domain);
}

export async function refreshDomainVerification(
  domainOrId: number | Domain,
): Promise<DomainVerificationRefreshResult> {
  const domain =
    typeof domainOrId === "number"
      ? await db.domain.findUnique({ where: { id: domainOrId } })
      : domainOrId;

  if (!domain) {
    throw new UnsendApiError({
      code: "NOT_FOUND",
      message: "Domain not found",
    });
  }

  const verificationState = await getDomainVerificationState(domain.id);
  const previousStatus = domain.status;
  const checkedAt = new Date();
  let dkimStatus: string | undefined;
  let spfDetails: string | undefined;
  let verificationError: string | null;
  let verificationStatus: DomainStatus;
  let lastCheckedTime: Date | string | null;
  let dmarcRecord: string | undefined;

  const isOwnedDomain =
    env.DZ23_MAIL_TRANSPORT === "smtp" &&
    (domain.verificationToken != null || domain.dkimSelector === "dz23");
  if (isOwnedDomain) {
    if (!domain.verificationToken) {
      throw new Error(
        "Owned SMTP domain is missing its DNS verification token",
      );
    }

    const verification = await verifyOwnedDns({
      domain: domain.name,
      verificationToken: domain.verificationToken,
      dkimSelector: domain.dkimSelector ?? "dz23",
      dkimPublicKey: domain.publicKey,
      mxHostname: `mail.${domain.name}`,
      spfInclude: domain.name,
      spfValue: `v=spf1 a:mail.${domain.name} mx ~all`,
    });
    const dkimKey = `TXT:${domain.dkimSelector ?? "dz23"}._domainkey.${domain.name}:`;
    const spfKey = `TXT:${domain.name}:`;
    const dmarcKey = `TXT:_dmarc.${domain.name}:`;
    const hasDrift = (key: string) =>
      verification.drift.some((item) => item.key === key);

    dkimStatus = hasDrift(dkimKey)
      ? DomainStatus.PENDING
      : DomainStatus.SUCCESS;
    spfDetails = hasDrift(spfKey) ? DomainStatus.PENDING : DomainStatus.SUCCESS;
    dmarcRecord = hasDrift(dmarcKey) ? undefined : "verified";
    verificationStatus = verification.verified
      ? DomainStatus.SUCCESS
      : DomainStatus.PENDING;
    verificationError = verification.verified ? null : "DNS_RECORDS_MISMATCH";
    lastCheckedTime = checkedAt;
  } else {
    const domainIdentity = await ses.getDomainIdentity(
      domain.name,
      domain.region,
    );
    dkimStatus = domainIdentity.DkimAttributes?.Status?.toString();
    spfDetails =
      domainIdentity.MailFromAttributes?.MailFromDomainStatus?.toString();
    verificationError =
      domainIdentity.VerificationInfo?.ErrorType?.toString() ?? null;
    verificationStatus = parseDomainStatus(
      domainIdentity.VerificationStatus?.toString(),
    );
    lastCheckedTime =
      domainIdentity.VerificationInfo?.LastCheckedTimestamp ?? null;
    const baseDomain = tldts.getDomain(domain.name);
    const _dmarcRecord = baseDomain ? await getDmarcRecord(baseDomain) : null;
    dmarcRecord = _dmarcRecord?.[0]?.[0];
  }

  const updatedDomain = await db.domain.update({
    where: {
      id: domain.id,
    },
    data: {
      dkimStatus: dkimStatus ?? null,
      spfDetails: spfDetails ?? null,
      status: verificationStatus,
      errorMessage: verificationError,
      dmarcAdded: Boolean(dmarcRecord),
      isVerifying: shouldContinueVerifying(
        verificationStatus,
        dkimStatus,
        spfDetails,
      ),
    },
  });

  await setDomainVerificationCheckedAt(domain.id, checkedAt);

  if (updatedDomain.status === DomainStatus.SUCCESS) {
    await markDomainEverVerified(domain.id);
  }

  if (
    shouldSendDomainStatusNotification({
      previousStatus,
      currentStatus: updatedDomain.status,
      hasEverVerified:
        verificationState.hasEverVerified ||
        updatedDomain.status === DomainStatus.SUCCESS,
      lastNotifiedStatus: verificationState.lastNotifiedStatus,
    })
  ) {
    const reservedNotification = await reserveDomainStatusNotification(
      domain.id,
      updatedDomain.status,
    );

    if (reservedNotification) {
      try {
        await sendDomainStatusNotification({
          domain: updatedDomain,
          previousStatus,
        });
        await setLastNotifiedDomainStatus(domain.id, updatedDomain.status);
      } catch (error) {
        logger.error(
          { err: error, domainId: domain.id, status: updatedDomain.status },
          "[DomainService]: Failed to send domain status notification",
        );
      }
    }
  }

  const normalizedDomain = {
    ...updatedDomain,
    dkimStatus: dkimStatus ?? null,
    spfDetails: spfDetails ?? null,
    dmarcAdded: Boolean(dmarcRecord),
  } satisfies Domain;

  const domainWithDns = withDnsRecords(normalizedDomain);
  const normalizedLastCheckedTime =
    lastCheckedTime instanceof Date
      ? lastCheckedTime.toISOString()
      : lastCheckedTime != null
        ? String(lastCheckedTime)
        : null;

  if (previousStatus !== domainWithDns.status) {
    const eventType: DomainWebhookEventType =
      domainWithDns.status === DomainStatus.SUCCESS
        ? "domain.verified"
        : "domain.updated";
    await emitDomainEvent(domainWithDns, eventType);
  }

  return {
    ...domainWithDns,
    dkimStatus: normalizedDomain.dkimStatus,
    spfDetails: normalizedDomain.spfDetails,
    verificationError,
    lastCheckedTime: normalizedLastCheckedTime,
    dmarcAdded: normalizedDomain.dmarcAdded,
    previousStatus,
    statusChanged: previousStatus !== domainWithDns.status,
    hasEverVerified:
      verificationState.hasEverVerified ||
      domainWithDns.status === DomainStatus.SUCCESS,
  };
}

export async function updateDomain(
  id: number,
  data: { clickTracking?: boolean; openTracking?: boolean },
) {
  const updated = await db.domain.update({
    where: { id },
    data,
  });

  await emitDomainEvent(updated, "domain.updated");

  return updated;
}

export async function deleteDomain(id: number) {
  const domain = await db.domain.findUnique({
    where: { id },
  });

  if (!domain) {
    throw new Error("Domain not found");
  }

  const deleted =
    env.DZ23_MAIL_TRANSPORT === "smtp"
      ? true
      : await ses.deleteDomain(
          domain.name,
          domain.region,
          domain.sesTenantId ?? undefined,
        );

  if (!deleted) throw new Error("Error in deleting domain");

  const restrictedApiKeys = await db.apiKey.findMany({
    where: { domainId: id, teamId: domain.teamId },
    select: { id: true },
  });
  const restrictedApiKeyIds = restrictedApiKeys.map(
    ({ id: apiKeyId }) => apiKeyId,
  );

  // API keys restricted to this domain must not become unrestricted team keys.
  // Revoke them together with the domain; email history is detached explicitly
  // above and remains available without a mutable domain association.
  const [, , , deletedRecord] = await db.$transaction([
    // Preserve immutable email history while removing the domain association.
    db.email.updateMany({
      where: { domainId: id, teamId: domain.teamId },
      data: { domainId: null },
    }),
    db.email.updateMany({
      where: {
        teamId: domain.teamId,
        apiId: { in: restrictedApiKeyIds },
      },
      data: { apiId: null },
    }),
    db.apiKey.deleteMany({ where: { domainId: id } }),
    db.domain.delete({ where: { id } }),
  ]);
  try {
    await clearDomainVerificationState(id);
  } catch (error) {
    logger.error(
      { err: error, domainId: id },
      "[DomainService]: Failed to clear domain verification state",
    );
  }

  await emitDomainEvent(domain, "domain.deleted");

  return deletedRecord;
}

export async function getDomains(
  teamId: number,
  options?: { domainId?: number },
) {
  const domains = await db.domain.findMany({
    where: {
      teamId,
      ...(options?.domainId ? { id: options.domainId } : {}),
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  return domains.map((d) => withDnsRecords(d));
}

async function getDmarcRecord(domain: string) {
  try {
    const dmarcRecord = await dnsResolveTxt(`_dmarc.${domain}`);
    return dmarcRecord;
  } catch (error) {
    logger.error({ err: error, domain }, "Error fetching DMARC record");
    return null; // or handle error as appropriate
  }
}

async function emitDomainEvent(domain: Domain, type: DomainWebhookEventType) {
  try {
    await WebhookService.emit(domain.teamId, type, buildDomainPayload(domain), {
      domainId: domain.id,
    });
  } catch (error) {
    logger.error(
      { error, domainId: domain.id, type },
      "[DomainService]: Failed to emit domain webhook event",
    );
  }
}

export async function isDomainVerificationDue(domain: Domain) {
  const verificationState = await getDomainVerificationState(domain.id);

  if (
    !verificationState.hasEverVerified &&
    domain.status === DomainStatus.FAILED &&
    !domain.isVerifying
  ) {
    return false;
  }

  const now = Date.now();
  const lastCheckedAt = verificationState.lastCheckedAt?.getTime() ?? 0;
  const intervalMs =
    verificationState.hasEverVerified ||
    VERIFIED_DOMAIN_STATUSES.has(domain.status)
      ? DOMAIN_VERIFIED_RECHECK_MS
      : DOMAIN_UNVERIFIED_RECHECK_MS;

  if (!verificationState.lastCheckedAt) {
    return true;
  }

  return now - lastCheckedAt >= intervalMs;
}
