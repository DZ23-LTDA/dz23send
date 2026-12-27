import { ProductModule } from "@prisma/client";
import { z } from "zod/v3";

import {
  createTRPCRouter,
  teamAdminProcedure,
  teamResourceProcedure,
  teamModuleScopedProcedure,
  protectedProcedure,
  domainProcedure,
  domainAdminProcedure,
} from "~/server/api/trpc";
import { db } from "~/server/db";
import {
  createDomain,
  deleteDomain,
  getDomain,
  getDomains,
  updateDomain,
} from "~/server/service/domain-service";
import { sendEmail } from "~/server/service/email-service";
import { SesSettingsService } from "~/server/service/ses-settings-service";
import { env } from "~/env";
import { isOwnedSmtpProduction } from "~/server/mail/transport-policy";
import {
  getValidSesRegions,
  sesRegionSchema,
} from "~/lib/zod/ses-setting-schema";

export const domainRouter = createTRPCRouter({
  getAvailableRegions: protectedProcedure.query(async () => {
    if (isOwnedSmtpProduction(env)) return [env.AWS_DEFAULT_REGION];
    const settings = await SesSettingsService.getAllSettings();
    return getValidSesRegions(settings.map((setting) => setting.region));
  }),

  createDomain: teamAdminProcedure
    .input(z.object({ name: z.string(), region: sesRegionSchema }))
    .mutation(async ({ ctx, input }) => {
      return createDomain(
        ctx.team.id,
        input.name,
        input.region,
        ctx.team.sesTenantId ?? undefined,
      );
    }),

  startVerification: domainAdminProcedure.mutation(async ({ ctx, input }) => {
    await ctx.db.domain.update({
      where: { id: input.id },
      data: { isVerifying: true },
    });
  }),

  domains: teamResourceProcedure("SEND", "read").query(async ({ ctx }) => {
    return getDomains(ctx.team.id);
  }),

  getDomain: domainProcedure.query(async ({ input, ctx }) => {
    return getDomain(input.id, ctx.team.id);
  }),

  updateDomain: domainAdminProcedure
    .input(
      z.object({
        clickTracking: z.boolean().optional(),
        openTracking: z.boolean().optional(),
      }),
    )
    .mutation(async ({ input }) => {
      return updateDomain(input.id, {
        clickTracking: input.clickTracking,
        openTracking: input.openTracking,
      });
    }),

  deleteDomain: domainAdminProcedure.mutation(async ({ input }) => {
    await deleteDomain(input.id);
    return { success: true };
  }),

  sendTestEmailFromDomain: teamModuleScopedProcedure(
    ProductModule.SEND,
    "write",
  )
    .input(z.object({ id: z.number() }))
    .mutation(
      async ({
        ctx: {
          session: { user },
          team,
        },
        input,
      }) => {
        const domain = await db.domain.findFirst({
          where: { id: input.id, teamId: team.id },
        });

        if (!domain) {
          throw new Error("Domain not found");
        }

        if (!user.email) {
          throw new Error("User email not found");
        }

        return sendEmail({
          teamId: team.id,
          to: user.email,
          from: `hello@${domain.name}`,
          subject: "DZ23 Send test email",
          text: "Olá, este é um e-mail de teste enviado pelo DZ23 Send.",
          html: "<p>Olá, este é um e-mail de teste enviado pelo DZ23 Send.</p>",
        });
      },
    ),
});
