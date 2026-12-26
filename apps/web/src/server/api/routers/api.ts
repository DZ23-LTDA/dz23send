import { z } from "zod/v3";
import { ApiPermission } from "@prisma/client";

import {
  apiKeyAdminProcedure,
  createTRPCRouter,
  teamAdminProcedure,
} from "~/server/api/trpc";
import {
  addApiKey,
  deleteApiKey,
  updateApiKey,
} from "~/server/service/api-service";
import { TRPCError } from "@trpc/server";
import { consumeStepUp, getSessionTokenFromCookie } from "~/server/webauthn/service";

async function requireApiKeyStepUp(args: {
  userId: number;
  headers: Headers;
  token?: string;
  action: "api_key.create" | "api_key.revoke";
}) {
  const sessionToken = getSessionTokenFromCookie(args.headers.get("cookie"));
  if (!sessionToken || !args.token) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PASSKEY_STEP_UP_REQUIRED" });
  }
  try {
    await consumeStepUp({ userId: args.userId, action: args.action, sessionToken, token: args.token });
  } catch {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "INVALID_PASSKEY_STEP_UP" });
  }
}

export const apiRouter = createTRPCRouter({
  createToken: teamAdminProcedure
    .input(
      z.object({
        name: z.string(),
        permission: z.nativeEnum(ApiPermission),
        domainId: z.number().int().positive().optional(),
        stepUpToken: z.string().min(1),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await requireApiKeyStepUp({ userId: ctx.session.user.id, headers: ctx.headers, token: input.stepUpToken, action: "api_key.create" });
      return await addApiKey({
        name: input.name,
        permission: input.permission,
        teamId: ctx.team.id,
        domainId: input.domainId,
      });
    }),

  getApiKeys: teamAdminProcedure.query(async ({ ctx }) => {
    const keys = await ctx.db.apiKey.findMany({
      where: {
        teamId: ctx.team.id,
      },
      select: {
        id: true,
        name: true,
        permission: true,
        partialToken: true,
        lastUsed: true,
        createdAt: true,
        domainId: true,
        domain: {
          select: {
            name: true,
          },
        },
        },
      orderBy: {
        createdAt: "desc",
      },
    });

    return keys;
  }),

  updateApiKey: apiKeyAdminProcedure
    .input(
      z.object({
        name: z.string().min(1).optional(),
        domainId: z.number().int().positive().nullable().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      return await updateApiKey({
        id: input.id,
        teamId: ctx.team.id,
        name: input.name,
        domainId: input.domainId,
      });
    }),

  deleteApiKey: apiKeyAdminProcedure
    .input(z.object({ stepUpToken: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
    await requireApiKeyStepUp({ userId: ctx.session.user.id, headers: ctx.headers, token: input.stepUpToken, action: "api_key.revoke" });
    return deleteApiKey(input.id, ctx.team.id);
    }),
});
