import { createHash } from "node:crypto";

import { env } from "~/env";
import { logger } from "~/server/logger/log";
import { getRedis, redisKey } from "~/server/redis";

const CHECK_AND_INCREMENT = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
local limit = tonumber(ARGV[1])
if current >= limit then return 0 end
current = redis.call('INCR', KEYS[1])
if current == 1 then redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2])) end
return current
`;

export function smtpAuthIdentityFingerprint(
  source: string,
  username: string,
): string {
  const identity = `${source.trim().toLowerCase()}\n${username.trim().toLowerCase()}`;
  return createHash("sha256").update(identity).digest("hex");
}

function keyFor(source: string, username: string): string {
  const digest = smtpAuthIdentityFingerprint(source, username);
  return redisKey(`smtp-auth-failure:${digest}`);
}

/** Distributed SMTP AUTH lockout shared by every SMTP edge replica. */
export async function allowSmtpAuthAttempt(
  source: string,
  username: string,
): Promise<boolean> {
  if (!source.trim() || !username.trim()) return false;
  const result = await getRedis().eval(
    CHECK_AND_INCREMENT,
    1,
    keyFor(source, username),
    String(env.SMTP_AUTH_RATE_LIMIT),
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
  await getRedis().del(keyFor(source, username));
}
