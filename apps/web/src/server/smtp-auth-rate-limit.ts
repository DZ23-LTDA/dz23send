import { createHash } from "node:crypto";

import { env } from "~/env";
import { logger } from "~/server/logger/log";
import { getRedis, redisKey } from "~/server/redis";

const CHECK_AND_INCREMENT = `
local identityCurrent = tonumber(redis.call('GET', KEYS[1]) or '0')
local sourceCurrent = tonumber(redis.call('GET', KEYS[2]) or '0')
local identityLimit = tonumber(ARGV[1])
local sourceLimit = tonumber(ARGV[2])
if identityCurrent >= identityLimit or sourceCurrent >= sourceLimit then return 0 end
identityCurrent = redis.call('INCR', KEYS[1])
sourceCurrent = redis.call('INCR', KEYS[2])
if identityCurrent == 1 then redis.call('EXPIRE', KEYS[1], tonumber(ARGV[3])) end
if sourceCurrent == 1 then redis.call('EXPIRE', KEYS[2], tonumber(ARGV[3])) end
return identityCurrent
`;

export function smtpAuthIdentityFingerprint(
  source: string,
  username: string,
): string {
  const identity = `${source.trim().toLowerCase()}\n${username.trim().toLowerCase()}`;
  return createHash("sha256").update(identity).digest("hex");
}

function identityKeyFor(source: string, username: string): string {
  const digest = smtpAuthIdentityFingerprint(source, username);
  return redisKey(`smtp-auth-failure:${digest}`);
}

function sourceKeyFor(source: string): string {
  const digest = createHash("sha256")
    .update(source.trim().toLowerCase())
    .digest("hex");
  return redisKey(`smtp-auth-source-failure:${digest}`);
}

/** Distributed SMTP AUTH lockout shared by every SMTP edge replica. */
export async function allowSmtpAuthAttempt(
  source: string,
  username: string,
): Promise<boolean> {
  if (!source.trim() || !username.trim()) return false;
  const result = await getRedis().eval(
    CHECK_AND_INCREMENT,
    2,
    identityKeyFor(source, username),
    sourceKeyFor(source),
    String(env.SMTP_AUTH_RATE_LIMIT),
    String(env.SMTP_AUTH_SOURCE_RATE_LIMIT),
    String(env.SMTP_AUTH_LOCKOUT_SECONDS),
  );
  const allowed = Number(result) > 0;
  if (!allowed) {
    logger.warn(
      {
        authIdentity: smtpAuthIdentityFingerprint(source, username),
        lockoutSeconds: env.SMTP_AUTH_LOCKOUT_SECONDS,
      },
      "SMTP AUTH lockout enforced",
    );
  }
  return allowed;
}

export async function clearSmtpAuthFailures(
  source: string,
  username: string,
): Promise<void> {
  if (!source.trim() || !username.trim()) return;
  await getRedis().del(identityKeyFor(source, username));
}
