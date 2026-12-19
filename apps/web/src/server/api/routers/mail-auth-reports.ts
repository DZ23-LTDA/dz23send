import { MailAuthReportType, Prisma } from "@prisma/client";
import { z } from "zod/v3";

import { createTRPCRouter, teamProcedure } from "~/server/api/trpc";

const reportTypeSchema = z.nativeEnum(MailAuthReportType).optional();

export const mailAuthReportsRouter = createTRPCRouter({
  list: teamProcedure
    .input(
      z.object({
        domainId: z.number().int().positive().optional(),
        type: reportTypeSchema,
        from: z.coerce.date().optional(),
        to: z.coerce.date().optional(),
        limit: z.number().int().min(1).max(100).default(50),
      }),
    )
    .query(async ({ ctx, input }) => {
      if (input.from && input.to && input.from > input.to) {
        throw new Error("REPORT_DATE_RANGE_INVALID");
      }

      const where: Prisma.MailAuthReportWhereInput = {
        teamId: ctx.team.id,
        domainId: input.domainId,
        type: input.type,
        periodEnd: {
          gte: input.from,
          lte: input.to,
        },
      };

      const reports = await ctx.db.mailAuthReport.findMany({
        where,
        orderBy: { periodEnd: "desc" },
        take: input.limit,
        select: {
          id: true,
          type: true,
          reportId: true,
          organizationName: true,
          periodStart: true,
          periodEnd: true,
          recordCount: true,
          successfulSessions: true,
          failedSessions: true,
          summary: true,
          domain: { select: { id: true, name: true } },
        },
      });

      return reports;
    }),
});
