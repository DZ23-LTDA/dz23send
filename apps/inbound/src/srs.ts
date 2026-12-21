import { createHmac, timingSafeEqual } from "node:crypto";

const SRS_PREFIX = "SRS0";
const SIGNATURE_BYTES = 18;
// RFC 5321 limits an SMTP path mailbox to 254 octets in practice. Keep the
// envelope below that limit so a forwarding hop cannot create an invalid SMTP
// MAIL FROM address.
const MAX_ADDRESS_BYTES = 254;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+$/;

export type SrsSecret = {
  id: string;
  value: string;
  activeFrom?: number;
  expiresAt?: number;
};

export type SrsMintOptions = {
  originalSender: string;
  tenantId: number;
  forwardingDomain: string;
  secrets: SrsSecret[];
  /** Opaque message correlation token used to reconcile forwarding bounces. */
  correlationId?: string;
  now?: number;
};

export type SrsVerifyOptions = {
  address: string;
  tenantId: number;
  forwardingDomain: string;
  secrets: SrsSecret[];
  now?: number;
  maxAgeSeconds?: number;
  maxFutureSkewSeconds?: number;
};

export type VerifiedSrs = {
  originalSender: string;
  tenantId: number;
  secretId: string;
  issuedAt: number;
  correlationId?: string;
};

function normalizeAddress(value: string): string {
  return value.trim().toLowerCase();
}

function assertDomain(domain: string): string {
  const normalized = normalizeAddress(domain);
  if (!normalized || normalized.includes("@") || !/^[a-z0-9.-]+$/.test(normalized)) {
    throw new Error("INVALID_SRS_DOMAIN");
  }
  return normalized;
}

function assertSecret(secret: SrsSecret): void {
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(secret.id) || secret.value.length < 16) {
    throw new Error("INVALID_SRS_SECRET");
  }
}

function activeSecret(secrets: SrsSecret[], now: number): SrsSecret {
  const active = secrets
    .filter((secret) => {
      assertSecret(secret);
      return (secret.activeFrom ?? Number.NEGATIVE_INFINITY) <= now &&
        (secret.expiresAt ?? Number.POSITIVE_INFINITY) >= now;
    })
    .sort((left, right) => (right.activeFrom ?? Number.NEGATIVE_INFINITY) - (left.activeFrom ?? Number.NEGATIVE_INFINITY));
  const secret = active[0];
  if (!secret) throw new Error("NO_ACTIVE_SRS_SECRET");
  return secret;
}

function signingInput(
  tenantId: number,
  issuedAt: number,
  secretId: string,
  originalSender: string,
  forwardingDomain: string,
  correlationId?: string,
): string {
  return `${SRS_PREFIX}|${tenantId}|${issuedAt}|${secretId}|${normalizeAddress(originalSender)}|${forwardingDomain}|${correlationId ?? ""}`;
}

function signature(secret: SrsSecret, input: string): string {
  return createHmac("sha256", secret.value).update(input, "utf8").digest().subarray(0, SIGNATURE_BYTES).toString("base64url");
}

function encodeSender(sender: string): string {
  return Buffer.from(normalizeAddress(sender), "utf8").toString("base64url");
}

function decodeSender(encoded: string): string {
  let decoded: string;
  try {
    decoded = Buffer.from(encoded, "base64url").toString("utf8");
  } catch {
    throw new Error("INVALID_SRS_ADDRESS");
  }
  if (!EMAIL_RE.test(decoded)) throw new Error("INVALID_SRS_ADDRESS");
  return decoded;
}

function encodeCorrelation(correlationId: string): string {
  if (!correlationId || correlationId.length > 128 || /[^A-Za-z0-9._:-]/.test(correlationId)) {
    throw new Error("INVALID_SRS_CORRELATION");
  }
  return Buffer.from(correlationId, "utf8").toString("base64url");
}

function decodeCorrelation(encoded: string | undefined): string | undefined {
  if (!encoded) return undefined;
  let decoded: string;
  try {
    decoded = Buffer.from(encoded, "base64url").toString("utf8");
  } catch {
    throw new Error("INVALID_SRS_CORRELATION");
  }
  if (!decoded || decoded.length > 128 || /[^A-Za-z0-9._:-]/.test(decoded)) {
    throw new Error("INVALID_SRS_CORRELATION");
  }
  return decoded;
}

function collapseNestedSender(
  sender: string,
  tenantId: number,
  forwardingDomain: string,
  secrets: SrsSecret[],
  now: number,
): string {
  // Rewriting an already rewritten sender must not recursively encode the
  // complete previous SRS address. When it is one of our authenticated SRS
  // envelopes, recover the original sender and mint a fresh envelope for the
  // current hop. Unknown external SRS addresses remain unchanged and are
  // rejected below if they cannot fit the SMTP limit.
  if (!sender.toUpperCase().startsWith(`${SRS_PREFIX}=`) || !sender.includes("@")) {
    return sender;
  }
  try {
    return verifySrsAddress({
      address: sender,
      tenantId,
      forwardingDomain,
      secrets,
      now,
    }).originalSender;
  } catch {
    return sender;
  }
}

export function mintSrsAddress(options: SrsMintOptions): string {
  const now = options.now ?? Math.floor(Date.now() / 1000);
  if (!Number.isInteger(options.tenantId) || options.tenantId < 1) throw new Error("INVALID_SRS_TENANT");
  const forwardingDomain = assertDomain(options.forwardingDomain);
  const secret = activeSecret(options.secrets, now);
  const originalSender = normalizeAddress(
    collapseNestedSender(
      options.originalSender.trim(),
      options.tenantId,
      forwardingDomain,
      options.secrets,
      now,
    ),
  );
  if (!EMAIL_RE.test(originalSender)) throw new Error("INVALID_SRS_SENDER");
  const payload = encodeSender(originalSender);
  const correlationId = options.correlationId
    ? encodeCorrelation(options.correlationId)
    : undefined;
  const input = signingInput(
    options.tenantId,
    now,
    secret.id,
    originalSender,
    forwardingDomain,
    options.correlationId,
  );
  const local = `${SRS_PREFIX}=${options.tenantId}=${now}=${secret.id}=${signature(secret, input)}=${payload}`;
  const result = `${local}${correlationId ? `=${correlationId}` : ""}@${forwardingDomain}`;
  if (Buffer.byteLength(result, "utf8") > MAX_ADDRESS_BYTES) throw new Error("SRS_ADDRESS_TOO_LONG");
  return result;
}

export function verifySrsAddress(options: SrsVerifyOptions): VerifiedSrs {
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const maxAgeSeconds = options.maxAgeSeconds ?? 7 * 24 * 60 * 60;
  const maxFutureSkewSeconds = options.maxFutureSkewSeconds ?? 300;
  const forwardingDomain = assertDomain(options.forwardingDomain);
  if (Buffer.byteLength(options.address, "utf8") > MAX_ADDRESS_BYTES) throw new Error("INVALID_SRS_ADDRESS");
  const at = options.address.lastIndexOf("@");
  const [prefix, tenantText, timestampText, secretId, providedSignature, encodedSender, encodedCorrelation] = options.address.slice(0, at).split("=");
  if (at < 0 || prefix !== SRS_PREFIX || !tenantText || !timestampText || !secretId || !providedSignature || !encodedSender || normalizeAddress(options.address.slice(at + 1)) !== forwardingDomain) {
    throw new Error("INVALID_SRS_ADDRESS");
  }
  const tenantId = Number(tenantText);
  const issuedAt = Number(timestampText);
  if (tenantId !== options.tenantId || !Number.isInteger(issuedAt) || issuedAt > now + maxFutureSkewSeconds || now - issuedAt > maxAgeSeconds) {
    throw new Error("SRS_EXPIRED_OR_INVALID_TIME");
  }
  const originalSender = decodeSender(encodedSender);
  const correlationId = decodeCorrelation(encodedCorrelation);
  const input = signingInput(tenantId, issuedAt, secretId, originalSender, forwardingDomain, correlationId);
  const expected = options.secrets.find((secret) => {
    assertSecret(secret);
    return secret.id === secretId &&
      (secret.activeFrom ?? Number.NEGATIVE_INFINITY) <= now &&
      (secret.expiresAt ?? Number.POSITIVE_INFINITY) >= now;
  });
  if (!expected) throw new Error("UNKNOWN_SRS_SECRET");
  const expectedSignature = Buffer.from(signature(expected, input), "utf8");
  const actualSignature = Buffer.from(providedSignature, "utf8");
  if (expectedSignature.length !== actualSignature.length || !timingSafeEqual(expectedSignature, actualSignature)) {
    throw new Error("INVALID_SRS_SIGNATURE");
  }
  return { originalSender, tenantId, secretId, issuedAt, ...(correlationId ? { correlationId } : {}) };
}
