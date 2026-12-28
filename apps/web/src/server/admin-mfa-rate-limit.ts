import { env } from "~/env";
import { getClientIp } from "~/server/auth-email-rate-limit";
import { logger } from "~/server/logger/log";
import { getRedis, redisKey } from "~/server/redis";

const WINDOW_SECONDS = 300;
const CHECK_AND_INCREMENT = `
local userCurrent = tonumber(redis.call('GET', KEYS[1]) or '0')
local sourceCurrent = tonumber(redis.call('GET', KEYS[2]) or '0')
local limit = tonumber(ARGV[1])
if userCurrent >= limit or sourceCurrent >= limit then return 0 end
userCurrent = redis.call('INCR', KEYS[1])
sourceCurrent = redis.call('INCR', KEYS[2])
if userCurrent == 1 then redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2])) end
if sourceCurrent == 1 then redis.call('EXPIRE', KEYS[2], tonumber(ARGV[2])) end
return userCurrent
`;

function unavailableResponse() {
  return Response.json(
    {
      error: {
        code: "SERVICE_UNAVAILABLE",
        message:
          "MFA rate limiting is temporarily unavailable. Try again later.",
      },
    },
    { status: 503 },
  );
}

/** Denies MFA attempts when the shared limiter cannot prove the request is within policy. */
export async function enforceAdminMfaRateLimit(
  request: Request,
  userId: number,
): Promise<Response | null> {
  const ip = getClientIp(request);
  if (!ip) return unavailableResponse();

  try {
    const redis = getRedis();
    const count = await redis.eval(
      CHECK_AND_INCREMENT,
      2,
      redisKey(`admin-mfa-user-rl:${userId}`),
      redisKey(`admin-mfa-source-rl:${ip}`),
      String(env.ADMIN_MFA_RATE_LIMIT),
      String(WINDOW_SECONDS),
    );
    if (Number(count) === 0) {
      logger.warn({ userId, ip }, "Admin MFA rate limit exceeded");
      return Response.json(
        { error: { code: "RATE_LIMITED", message: "Too many MFA attempts" } },
        { status: 429 },
      );
    }
  } catch (error) {
    logger.error({ err: error, userId }, "Admin MFA rate limit failed");
    return unavailableResponse();
  }

  return null;
}
