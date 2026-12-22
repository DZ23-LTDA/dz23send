import { EmailUsageType, Subscription } from "@prisma/client";
import { db } from "../db";

function utcDateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

/**
 * Gets the monthly and daily usage for a team
 * @param teamId - The team ID to get usage for
 * @param db - Prisma database client
 * @param subscription - Optional subscription to determine billing period start
 * @returns Object containing month and day usage arrays
 */
export async function getThisMonthUsage(teamId: number) {
  const team = await db.team.findUnique({
    where: { id: teamId },
  });

  if (!team) {
    throw new Error("Team not found");
  }

  let subscription: Subscription | null = null;
  const isPaidPlan = team.plan !== "FREE";

  if (isPaidPlan) {
    subscription = await db.subscription.findFirst({
      where: { teamId: team.id },
      orderBy: { status: "asc" },
    });
  }

  const isoStartDate = subscription?.currentPeriodStart
    ? utcDateKey(subscription.currentPeriodStart)
    : `${utcDateKey(new Date()).slice(0, 8)}01`; // First day of current month
  const today = utcDateKey(new Date());

  const [monthUsage, dayUsage] = await Promise.all([
    // Get month usage
    db.$queryRaw<Array<{ type: EmailUsageType; sent: number }>>`
        SELECT 
          type,
          SUM(sent)::integer AS sent
        FROM "DailyEmailUsage"
        WHERE "teamId" = ${team.id}
        AND "date" >= ${isoStartDate}
        GROUP BY "type"
      `,
    // Get today's usage
    db.$queryRaw<Array<{ type: EmailUsageType; sent: number }>>`
        SELECT 
          type,
          SUM(sent)::integer AS sent
        FROM "DailyEmailUsage"
        WHERE "teamId" = ${team.id}
        AND "date" = ${today}
        GROUP BY "type"
      `,
  ]);

  return {
    month: monthUsage,
    day: dayUsage,
  };
}
