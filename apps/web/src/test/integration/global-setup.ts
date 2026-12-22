import { db } from "~/server/db";
import { getRedis } from "~/server/redis";

/**
 * Integration files share these singletons. They must stay open between files
 * so the next fixture cannot race a Prisma/Redis shutdown; close them once,
 * after Vitest has finished the complete serial integration suite.
 */
export function setup() {
  return async function teardown() {
    await db.$disconnect();

    const redis = getRedis();
    if (redis.status !== "close") {
      await redis.quit();
      redis.disconnect();
    }
  };
}
