import { Prisma } from "@prisma/client";
import { db } from "~/server/db";
import { getRedis } from "~/server/redis";

export const integrationEnabled = process.env.RUN_INTEGRATION === "true";

export async function resetDatabase() {
  const rows = await db.$queryRaw<Array<{ tablename: string }>>(Prisma.sql`
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename != '_prisma_migrations'
  `);

  if (rows.length === 0) {
    return;
  }

  const tables = rows.map((row) => `"public"."${row.tablename}"`).join(", ");

  await db.$executeRawUnsafe(
    `TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE;`,
  );

  // Migrations seed the first commercial catalog in a real environment, but
  // this helper truncates every application table between integration tests.
  // Recreate that immutable reference snapshot so subscription FKs remain
  // meaningful after a reset.
  await db.planCatalogVersion.create({
    data: {
      id: "catalog-v1",
      version: 1,
      effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
      entries: {
        create: [
          {
            id: "catalog-v1-free",
            plan: "FREE",
            monthlyPriceCents: 0,
            includedUnits: 3000,
            unitPriceCents: 0,
          },
          {
            id: "catalog-v1-basic",
            plan: "BASIC",
            monthlyPriceCents: 1000,
            includedUnits: 25000,
            unitPriceCents: 1,
          },
        ],
      },
    },
  });
}

export async function resetRedis() {
  await getRedis().flushdb();
}

export async function closeIntegrationConnections() {
  await db.$disconnect();

  const redis = getRedis();
  if (redis.status !== "end") {
    await redis.quit();
  }
}
