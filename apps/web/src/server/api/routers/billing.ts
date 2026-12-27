import { z } from "zod/v3";
import { ProductModule } from "@prisma/client";
import { getThisMonthUsage } from "~/server/service/usage-service";

import {
  createTRPCRouter,
  teamBillingReadProcedure,
  teamBillingProcedure,
} from "~/server/api/trpc";
import {
  createCheckoutSessionForTeam,
  getManageSessionUrl,
} from "~/server/billing/payments";
import { db } from "~/server/db";
import { TeamService } from "~/server/service/team-service";
import { getModuleEntitlements } from "~/server/billing/module-entitlements";
import {
  SAFE_SUBSCRIPTION_SELECT,
  toSafeSubscriptionDetails,
} from "~/server/billing/subscription-dto";

export const billingRouter = createTRPCRouter({
  createCheckoutSession: teamBillingProcedure
    .input(
      z
        .object({
          modules: z.array(z.nativeEnum(ProductModule)).min(1).optional(),
          idempotencyKey: z.string().trim().min(1).max(255).optional(),
        })
        .optional(),
    )
    .mutation(async ({ ctx, input }) => {
      return (
        await createCheckoutSessionForTeam(ctx.team.id, input?.modules, {
          idempotencyKey: input?.idempotencyKey,
        })
      ).url;
    }),

  getManageSessionUrl: teamBillingProcedure.mutation(async ({ ctx }) => {
    return await getManageSessionUrl(ctx.team.id);
  }),

  getThisMonthUsage: teamBillingReadProcedure.query(async ({ ctx }) => {
    return await getThisMonthUsage(ctx.team.id);
  }),

  getSubscriptionDetails: teamBillingReadProcedure.query(async ({ ctx }) => {
    const subscription = await db.subscription.findFirst({
      where: { teamId: ctx.team.id },
      orderBy: { status: "asc" },
      select: SAFE_SUBSCRIPTION_SELECT,
    });

    return toSafeSubscriptionDetails(subscription);
  }),

  getModuleEntitlements: teamBillingReadProcedure.query(async ({ ctx }) => {
    return getModuleEntitlements(ctx.team.id);
  }),

  updateBillingEmail: teamBillingProcedure
    .input(
      z.object({
        billingEmail: z.string().email(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { billingEmail } = input;

      await TeamService.updateTeam(ctx.team.id, { billingEmail });
    }),
});
