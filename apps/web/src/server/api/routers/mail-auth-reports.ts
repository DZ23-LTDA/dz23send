import { MailAuthReportType, Prisma } from "@prisma/client";
import { z } from "zod/v3";

import { createTRPCRouter, teamAdminProcedure } from "~/server/api/trpc";

const reportTypeSchema = z.nativeEnum(MailAuthReportType).optional();

export const mailAuthReportsRouter = createTRPCRouter({
  list: teamAdminProcedure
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
  roleStatus: teamAdminProcedure
    .input(z.object({ domainId: z.number().int().positive().optional() }))
    .query(async ({ ctx, input }) => {
      const domains = await ctx.db.domain.findMany({
        where: { teamId: ctx.team.id, id: input.domainId },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      });
      const mailboxes = await ctx.db.mailbox.findMany({
        where: { teamId: ctx.team.id },
        select: {
          address: true,
          enabled: true,
          messages: {
            select: { createdAt: true },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      });
      const mailboxByAddress = new Map(
        mailboxes.map((mailbox) => [mailbox.address.toLowerCase(), mailbox]),
      );

      return domains.flatMap((domain) =>
        ["postmaster", "abuse", "tlsrpt"].map((localPart) => {
          const mailbox = mailboxByAddress.get(
            `${localPart}@${domain.name.toLowerCase()}`,
          );
          return {
            domainId: domain.id,
            domain: domain.name,
            role: localPart,
            exists: Boolean(mailbox),
            enabled: mailbox?.enabled ?? false,
            lastReceivedAt: mailbox?.messages[0]?.createdAt ?? null,
          };
        }),
      );
    }),
});
