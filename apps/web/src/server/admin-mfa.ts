import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

import { env } from "~/env";
import { db } from "~/server/db";

const TOTP_STEP_MS = 30_000;
const TOTP_DIGITS = 6;
const TOTP_SECRET_BYTES = 20;
const RECOVERY_CODE_COUNT = 10;
const TOKEN_TTL_SECONDS = 12 * 60 * 60;
export const ADMIN_MFA_COOKIE = "dz23-admin-mfa";
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base64Url(value: Buffer) {
  return value.toString("base64url");
}

function fromBase64Url(value: string) {
  return Buffer.from(value, "base64url");
}

function base32Encode(value: Buffer) {
  let bits = 0;
  let buffer = 0;
  let output = "";
  for (const byte of value) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(buffer >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(buffer << (5 - bits)) & 31];
  return output;
}

function base32Decode(value: string) {
  const normalized = value.replace(/=+$/g, "").toUpperCase();
  let bits = 0;
  let buffer = 0;
  const output: number[] = [];
  for (const character of normalized) {
    const index = BASE32_ALPHABET.indexOf(character);
    if (index < 0) throw new Error("Invalid TOTP secret");
    buffer = (buffer << 5) | index;
    bits += 5;
    if (bits >= 8) {
      output.push((buffer >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}

function masterKey() {
  if (!env.NEXTAUTH_SECRET)
    throw new Error("NEXTAUTH_SECRET is required for admin MFA");
  return createHash("sha256").update(env.NEXTAUTH_SECRET).digest();
}

export function generateTotpSecret() {
  return base32Encode(randomBytes(TOTP_SECRET_BYTES));
}

export function buildTotpUri(secret: string, account: string) {
  const label = encodeURIComponent(`DZ23:${account}`);
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=DZ23&algorithm=SHA1&digits=${TOTP_DIGITS}&period=30`;
}

function hotp(secret: string, counter: number) {
  const key = base32Decode(secret);
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", key).update(message).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary =
    ((digest[offset]! & 0x7f) << 24) |
    ((digest[offset + 1]! & 0xff) << 16) |
    ((digest[offset + 2]! & 0xff) << 8) |
    (digest[offset + 3]! & 0xff);
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, "0");
}

export function verifyTotpCode(secret: string, code: string, now = Date.now()) {
  if (!/^\d{6}$/.test(code)) return false;
  const counter = Math.floor(now / TOTP_STEP_MS);
  const supplied = Buffer.from(code);
  for (const offset of [-1, 0, 1]) {
    const expected = Buffer.from(hotp(secret, counter + offset));
    if (timingSafeEqual(supplied, expected)) return true;
  }
  return false;
}

export function encryptAdminMfaSecret(secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(secret, "utf8"),
    cipher.final(),
  ]);
  return [
    base64Url(iv),
    base64Url(cipher.getAuthTag()),
    base64Url(ciphertext),
  ].join(".");
}

export function decryptAdminMfaSecret(value: string) {
  const [ivValue, tagValue, ciphertextValue] = value.split(".");
  if (!ivValue || !tagValue || !ciphertextValue)
    throw new Error("Invalid admin MFA secret");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    masterKey(),
    fromBase64Url(ivValue),
  );
  decipher.setAuthTag(fromBase64Url(tagValue));
  return Buffer.concat([
    decipher.update(fromBase64Url(ciphertextValue)),
    decipher.final(),
  ]).toString("utf8");
}

function hashRecoveryCode(code: string, salt = randomBytes(16)) {
  // Recovery codes are generated from 40 bits of random material and are not
  // user-chosen passwords. A salted SHA-256 digest avoids keeping plaintext
  // codes while keeping verification bounded under a database lock.
  const digest = createHash("sha256").update(salt).update(code).digest();
  return `${base64Url(salt)}.${base64Url(digest)}`;
}

function recoveryCodeMatches(code: string, stored: string) {
  const [saltValue, hashValue] = stored.split(".");
  if (!saltValue || !hashValue) return false;
  const expected = fromBase64Url(hashValue);
  const actual = createHash("sha256")
    .update(fromBase64Url(saltValue))
    .update(code)
    .digest();
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function generateRecoveryCodes() {
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, () =>
    randomBytes(5).toString("hex").toUpperCase(),
  );
  return { codes, hashes: codes.map((code) => hashRecoveryCode(code)) };
}

export function consumeRecoveryCode(code: string, hashes: string[]) {
  const normalized = code.trim().toUpperCase();
  const index = hashes.findIndex((hash) =>
    recoveryCodeMatches(normalized, hash),
  );
  if (index < 0) return null;
  return hashes.filter((_, hashIndex) => hashIndex !== index);
}

export function createAdminMfaToken(
  userId: number,
  sessionToken: string,
  now = Date.now(),
) {
  const expiresAt = Math.floor(now / 1000) + TOKEN_TTL_SECONDS;
  const sessionHash = createHash("sha256")
    .update(sessionToken)
    .digest("base64url");
  const payload = `${userId}.${expiresAt}.${sessionHash}`;
  const signature = createHmac("sha256", masterKey())
    .update(payload)
    .digest("base64url");
  return `${base64Url(Buffer.from(payload))}.${signature}`;
}

export function verifyAdminMfaToken(
  token: string,
  userId: number,
  sessionToken: string,
  now = Date.now(),
) {
  const [payloadValue, signature] = token.split(".");
  if (!payloadValue || !signature) return false;
  const payload = fromBase64Url(payloadValue).toString("utf8");
  const expected = createHmac("sha256", masterKey())
    .update(payload)
    .digest("base64url");
  if (
    signature.length !== expected.length ||
    !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
  )
    return false;
  const [idValue, expiresValue, sessionHash] = payload.split(".");
  const expectedSessionHash = createHash("sha256")
    .update(sessionToken)
    .digest("base64url");
  return (
    Number(idValue) === userId &&
    Number(expiresValue) > Math.floor(now / 1000) &&
    sessionHash === expectedSessionHash
  );
}

function readCookie(header: string | null, name: string) {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=") || null;
  }
  return null;
}

export function getNextAuthSessionToken(header: string | null) {
  return (
    readCookie(header, "__Secure-next-auth.session-token") ??
    readCookie(header, "next-auth.session-token")
  );
}

export async function isAdminMfaAuthorized(headers: Headers, userId: number) {
  const sessionToken = getNextAuthSessionToken(headers.get("cookie"));
  const mfaToken = readCookie(headers.get("cookie"), ADMIN_MFA_COOKIE);
  if (!sessionToken || !mfaToken) return false;
  const config = await db.adminMfa.findUnique({
    where: { userId },
    select: { enabledAt: true },
  });
  return Boolean(
    config?.enabledAt && verifyAdminMfaToken(mfaToken, userId, sessionToken),
  );
}
