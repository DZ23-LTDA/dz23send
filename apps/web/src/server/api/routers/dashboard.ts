import { z } from "zod/v3";
import { createTRPCRouter, teamProcedure } from "~/server/api/trpc";
import { emailTimeSeries, reputationMetricsData } from "~/server/service/dashboard-service";
import { getOutboundUsage } from "~/server/service/dz23-usage-service";
import { subDays } from "date-fns";

export const dashboardRouter = createTRPCRouter({
  outboundUsage: teamProcedure
    .input(z.object({ days: z.number().int().min(1).max(366).default(30) }))
    .query(({ ctx, input }) => getOutboundUsage(ctx.team.id, subDays(new Date(), input.days))),
  emailTimeSeries: teamProcedure
    .input(
      z.object({
        days: z.number().optional(),
        domain: z.number().optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      const { team } = ctx;

      const response = await emailTimeSeries({team, days: input.days, domain: input.domain})

      return response
    }),

  reputationMetricsData: teamProcedure
    .input(
      z.object({
        domain: z.number().optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      const { team } = ctx;
      const response = await reputationMetricsData({team, domain: input.domain})

      return response;
    }),
});
