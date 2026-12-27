/**
 * YOU PROBABLY DON'T NEED TO EDIT THIS FILE, UNLESS:
 * 1. You want to modify request context (see Part 1).
 * 2. You want to create a new middleware or type of procedure (see Part 3).
 *
 * TL;DR - This is where all the tRPC server stuff is created and plugged in. The pieces you will
 * need to use are documented accordingly near the end.
 */

import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { z, ZodError } from "zod/v3";

import { getServerAuthSession } from "~/server/auth";
import { db } from "~/server/db";
import { isPlatformAdmin } from "~/server/platform-admin";
import { getChildLogger, withLogger } from "../logger/log";
import { randomUUID } from "crypto";
import { ProductModule } from "@prisma/client";
import { hasModuleEntitlement } from "~/server/billing/module-entitlements";
import { parseActiveTeamCookie } from "~/server/team-selection";
import { TeamService } from "~/server/service/team-service";
import { isAdminMfaAuthorized } from "~/server/admin-mfa";
import { canAccessTeamResource, type TeamResource } from "~/server/team-roles";
import { LimitReason } from "~/lib/constants/plans";

/**
 * 1. CONTEXT
 *
 * This section defines the "contexts" that are available in the backend API.
 *
 * These allow you to access things when processing a request, like the database, the session, etc.
 *
 * This helper generates the "internals" for a tRPC context. The API handler and RSC clients each
 * wrap this and provides the required context.
 *
 * @see https://trpc.io/docs/server/context
 */
export const createTRPCContext = async (opts: { headers: Headers }) => {
  const session = await getServerAuthSession();

  return {
    db,
    session,
    ...opts,
    activeTeamId: parseActiveTeamCookie(opts.headers),
  };
};

/**
 * 2. INITIALIZATION
 *
 * This is where the tRPC API is initialized, connecting the context and transformer. We also parse
 * ZodErrors so that you get typesafety on the frontend if your procedure fails due to validation
 * errors on the backend.
 */
const t = initTRPC.context<typeof createTRPCContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    return {
      ...shape,
      data: {
        ...shape.data,
        zodError:
          error.cause instanceof ZodError ? error.cause.flatten() : null,
      },
    };
  },
});

/**
 * Create a server-side caller.
 *
 * @see https://trpc.io/docs/server/server-side-calls
 */
export const createCallerFactory = t.createCallerFactory;

/**
 * 3. ROUTER & PROCEDURE (THE IMPORTANT BIT)
 *
 * These are the pieces you use to build your tRPC API. You should import these a lot in the
 * "/src/server/api/routers" directory.
 */

/**
 * This is how you create new routers and sub-routers in your tRPC API.
 *
 * @see https://trpc.io/docs/router
 */
export const createTRPCRouter = t.router;

/**
 * Public (unauthenticated) procedure
 *
 * This is the base piece you use to build new queries and mutations on your tRPC API. It does not
 * guarantee that a user querying is authorized, but you can still access user session data if they
 * are logged in.
 */
export const publicProcedure = t.procedure;

/**
 * Authenticated (session-required) procedure
 *
 * Ensures a session exists but does not enforce waitlist status. Useful for flows where waitlisted
 * users should still have access (e.g., waitlist management).
 */
export const authedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.session || !ctx.session.user) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }

  return next({
    ctx: {
      session: { ...ctx.session, user: ctx.session.user },
    },
  });
});

/**
 * Protected (authenticated) procedure
 *
 * If you want a query or mutation to ONLY be accessible to logged in users, use this. It verifies
 * the session is valid and guarantees `ctx.session.user` is not null.
 *
 * @see https://trpc.io/docs/procedures
 */
export const protectedProcedure = authedProcedure.use(({ ctx, next }) => {
  if (ctx.session.user.isWaitlisted) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }

  return next();
});

export const teamProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  const { teamUser, selectionRequired } = await TeamService.resolveTeamContext(
    ctx.session.user.id,
    ctx.activeTeamId,
  );

  if (selectionRequired) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "TEAM_SELECTION_REQUIRED",
    });
  }

  if (!teamUser) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Team not found" });
  }

  return withLogger(
    getChildLogger({
      teamId: teamUser.team.id,
      requestId: randomUUID(),
    }),
    async () => {
      return next({
        ctx: {
          team: teamUser.team,
          teamUser,
          session: { ...ctx.session, user: ctx.session.user },
        },
      });
    },
  );
});

export const teamAdminProcedure = teamProcedure.use(async ({ ctx, next }) => {
  if (!canAccessTeamResource(ctx.teamUser.role, "TEAM_ADMIN", "manage")) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "You are not authorized to perform this action",
    });
  }

  return next();
});

export const teamBillingProcedure = teamProcedure.use(async ({ ctx, next }) => {
  if (!canAccessTeamResource(ctx.teamUser.role, "BILLING", "write")) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "You are not authorized to manage billing",
    });
  }

  return next();
});

export const teamBillingReadProcedure = teamProcedure.use(
  async ({ ctx, next }) => {
    if (!canAccessTeamResource(ctx.teamUser.role, "BILLING", "read")) {
      throw new TRPCError({
        code: "UNAUTHORIZED",
        message: "You are not authorized to read billing data",
      });
    }

    return next();
  },
);

export const teamSupportProcedure = teamProcedure.use(async ({ ctx, next }) => {
  if (!canAccessTeamResource(ctx.teamUser.role, "SUPPORT", "read")) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "You are not authorized to access support operations",
    });
  }

  return next();
});

export const teamModuleProcedure = (module: ProductModule) =>
  teamProcedure.use(async ({ ctx, next }) => {
    if (!(await hasModuleEntitlement(ctx.team.id, module))) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: `The ${module.toLowerCase()} module is not enabled for this team`,
      });
    }
    return next();
  });

const moduleResource: Record<ProductModule, "SEND" | "FORWARD" | "MAILBOX"> = {
  [ProductModule.SEND]: "SEND",
  [ProductModule.FORWARD]: "FORWARD",
  [ProductModule.MAILBOX]: "MAILBOX",
};

export const teamModuleScopedProcedure = (
  module: ProductModule,
  action: "read" | "write" | "manage",
) =>
  teamModuleProcedure(module).use(async ({ ctx, next }) => {
    if (
      !canAccessTeamResource(ctx.teamUser.role, moduleResource[module], action)
    ) {
      throw new TRPCError({
        code: "UNAUTHORIZED",
        message: "You are not authorized for this mail resource action",
      });
    }
    return next();
  });

export const teamResourceProcedure = (
  resource: TeamResource,
  action: "read" | "write" | "manage",
) =>
  teamProcedure.use(async ({ ctx, next }) => {
    if (!canAccessTeamResource(ctx.teamUser.role, resource, action)) {
      throw new TRPCError({
        code: "UNAUTHORIZED",
        message: "You are not authorized for this tenant resource action",
      });
    }
    return next();
  });

const limitResourcePolicy: Partial<
  Record<LimitReason, { resource: TeamResource; action: "read" | "manage" }>
> = {
  [LimitReason.DOMAIN]: { resource: "SEND", action: "read" },
  [LimitReason.CONTACT_BOOK]: { resource: "CONTACTS", action: "read" },
  [LimitReason.TEAM_MEMBER]: { resource: "TEAM_ADMIN", action: "manage" },
  [LimitReason.WEBHOOK]: { resource: "TEAM_ADMIN", action: "manage" },
};

/**
 * Tenant limit reads are scoped to the resource whose limit is being checked.
 * UI limit checks must not become a generic tenant-data oracle for unrelated
 * roles or resources.
 */
export const assertTeamLimitAccess = (role: string, type: LimitReason) => {
  const policy = limitResourcePolicy[type];

  if (!policy || !canAccessTeamResource(role, policy.resource, policy.action)) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "You are not authorized to read this tenant limit",
    });
  }
};

export const teamModuleAdminProcedure = (module: ProductModule) =>
  teamModuleProcedure(module).use(async ({ ctx, next }) => {
    if (!canAccessTeamResource(ctx.teamUser.role, "TEAM_ADMIN", "manage")) {
      throw new TRPCError({
        code: "UNAUTHORIZED",
        message: "You are not authorized to perform this action",
      });
    }
    return next();
  });

export const domainProcedure = teamResourceProcedure("SEND", "read")
  .input(z.object({ id: z.number() }))
  .use(async ({ ctx, next, input }) => {
    const domain = await db.domain.findUnique({
      where: { id: input.id, teamId: ctx.team.id },
    });
    if (!domain) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Domain not found" });
    }

    return next({ ctx: { ...ctx, domain } });
  });

export const domainAdminProcedure = domainProcedure.use(
  async ({ ctx, next }) => {
    if (!canAccessTeamResource(ctx.teamUser.role, "TEAM_ADMIN", "manage")) {
      throw new TRPCError({
        code: "UNAUTHORIZED",
        message: "You are not authorized to manage domains",
      });
    }
    return next();
  },
);

export const emailProcedure = teamProcedure
  .input(z.object({ id: z.string() }))
  .use(async ({ ctx, next, input }) => {
    const email = await db.email.findUnique({
      where: { id: input.id, teamId: ctx.team.id },
    });
    if (!email) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Email not found" });
    }

    return next({ ctx: { ...ctx, email } });
  });

export const emailResourceProcedure = (action: "read" | "write" | "manage") =>
  emailProcedure.use(async ({ ctx, next }) => {
    if (!canAccessTeamResource(ctx.teamUser.role, "SEND", action)) {
      throw new TRPCError({
        code: "UNAUTHORIZED",
        message: "You are not authorized for email operations",
      });
    }
    return next();
  });

export const apiKeyProcedure = teamProcedure
  .input(z.object({ id: z.number() }))
  .use(async ({ ctx, next, input }) => {
    const apiKey = await db.apiKey.findUnique({
      where: { id: input.id, teamId: ctx.team.id },
    });
    if (!apiKey) {
      throw new TRPCError({ code: "NOT_FOUND", message: "API key not found" });
    }

    return next({ ctx: { ...ctx, apiKey } });
  });

export const apiKeyAdminProcedure = apiKeyProcedure.use(
  async ({ ctx, next }) => {
    if (!canAccessTeamResource(ctx.teamUser.role, "API_KEYS", "manage")) {
      throw new TRPCError({
        code: "UNAUTHORIZED",
        message: "You are not authorized to manage API keys",
      });
    }
    return next();
  },
);

export const contactBookProcedure = teamProcedure
  .input(
    z.object({
      contactBookId: z.string(),
    }),
  )
  .use(async ({ ctx, next, input }) => {
    const contactBook = await db.contactBook.findUnique({
      where: { id: input.contactBookId, teamId: ctx.team.id },
    });
    if (!contactBook) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Contact book not found",
      });
    }

    return next({ ctx: { ...ctx, contactBook } });
  });

export const contactBookResourceProcedure = (
  action: "read" | "write" | "manage",
) =>
  contactBookProcedure.use(async ({ ctx, next }) => {
    if (!canAccessTeamResource(ctx.teamUser.role, "CONTACTS", action)) {
      throw new TRPCError({
        code: "UNAUTHORIZED",
        message: "You are not authorized for contact operations",
      });
    }
    return next();
  });

export const campaignProcedure = teamProcedure
  .input(
    z.object({
      campaignId: z.string(),
    }),
  )
  .use(async ({ ctx, next, input }) => {
    const campaign = await db.campaign.findUnique({
      where: { id: input.campaignId, teamId: ctx.team.id },
    });
    if (!campaign) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Campaign not found",
      });
    }

    return next({ ctx: { ...ctx, campaign } });
  });

export const campaignResourceProcedure = (
  action: "read" | "write" | "manage",
) =>
  campaignProcedure.use(async ({ ctx, next }) => {
    if (!canAccessTeamResource(ctx.teamUser.role, "SEND", action)) {
      throw new TRPCError({
        code: "UNAUTHORIZED",
        message: "You are not authorized for campaign operations",
      });
    }
    return next();
  });

export const campaignSendProcedure = teamModuleScopedProcedure(
  ProductModule.SEND,
  "write",
)
  .input(
    z.object({
      campaignId: z.string(),
    }),
  )
  .use(async ({ ctx, next, input }) => {
    const campaign = await db.campaign.findUnique({
      where: { id: input.campaignId, teamId: ctx.team.id },
    });
    if (!campaign) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Campaign not found",
      });
    }

    return next({ ctx: { ...ctx, campaign } });
  });

export const templateProcedure = teamProcedure
  .input(
    z.object({
      templateId: z.string(),
    }),
  )
  .use(async ({ ctx, next, input }) => {
    const template = await db.template.findUnique({
      where: { id: input.templateId, teamId: ctx.team.id },
    });
    if (!template) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Template not found",
      });
    }

    return next({ ctx: { ...ctx, template } });
  });

export const templateResourceProcedure = (
  action: "read" | "write" | "manage",
) =>
  templateProcedure.use(async ({ ctx, next }) => {
    if (!canAccessTeamResource(ctx.teamUser.role, "TEMPLATES", action)) {
      throw new TRPCError({
        code: "UNAUTHORIZED",
        message: "You are not authorized for template operations",
      });
    }
    return next();
  });

/**
 * To manage application settings. Only the platform admin is allowed, see `isPlatformAdmin`
 */
export const adminProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  if (!(await isPlatformAdmin(ctx.session.user))) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }
  if (
    process.env.NODE_ENV === "production" &&
    !(await isAdminMfaAuthorized(ctx.headers, ctx.session.user.id))
  ) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "ADMIN_MFA_REQUIRED",
    });
  }
  return next();
});
