import { env } from "~/env";
import { getClientIp } from "~/server/auth-email-rate-limit";
import { logger } from "~/server/logger/log";
import { getRedis, redisKey } from "~/server/redis";

const WINDOW_SECONDS = 300;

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
    const key = redisKey(`admin-mfa-rl:${userId}:${ip}`);
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, WINDOW_SECONDS);
    if (count > env.ADMIN_MFA_RATE_LIMIT) {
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
