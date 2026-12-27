import { TRPCError } from "@trpc/server";
import { z } from "zod/v3";
import { ProductModule } from "@prisma/client";
import {
  createTRPCRouter,
  teamModuleAdminProcedure,
  teamModuleScopedProcedure,
} from "~/server/api/trpc";
import {
  createAlias,
  createForwardingDestination,
  importAliasesFromCsv,
  listForwardingDestinations,
  listAliases,
  MAX_DESTINATIONS_PER_ALIAS,
  revokeForwardingDestination,
  rotateForwardingDestinationVerification,
  verifyForwardingDestination,
} from "~/server/service/alias-service";
import {
  activateMxCutover,
  beginMxCutoverParallel,
  createMxCutoverPlan,
  inspectMxCutoverPlan,
  listMxCutoverPlans,
  rollbackMxCutover,
  verifyMxCutoverPlan,
} from "~/server/service/mx-cutover-service";

const forwardingProcedure = teamModuleScopedProcedure(
  ProductModule.FORWARD,
  "write",
);
const forwardingAdminProcedure = teamModuleAdminProcedure(
  ProductModule.FORWARD,
);

function rethrow(error: unknown): never {
  if (
    error instanceof Error &&
    error.message === "INVALID_DESTINATION_VERIFICATION"
  ) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Invalid destination verification",
    });
  }
  if (
    error instanceof Error &&
    error.message === "DESTINATION_LIMIT_EXCEEDED"
  ) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "An alias can have at most 10 destinations",
    });
  }
  if (error instanceof Error && error.message === "DESTINATIONS_NOT_VERIFIED") {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "All destinations must be verified",
    });
  }
  if (error instanceof Error && error.message === "DESTINATION_NOT_FOUND") {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Forwarding destination not found",
    });
  }
  if (
    error instanceof Error &&
    error.message === "DESTINATION_ALREADY_VERIFIED"
  ) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Forwarding destination is already verified",
    });
  }
  if (error instanceof Error && error.message === "DZ23_FROM_EMAIL_REQUIRED") {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "DZ23 sender address is not configured",
    });
  }
  if (
    error instanceof Error &&
    error.message === "MX_CUTOVER_DNS_NOT_VERIFIED"
  ) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message:
        "Candidate MX records must be verified within the last 15 minutes",
    });
  }
  if (error instanceof Error && error.message === "MX_CUTOVER_NOT_FOUND") {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "MX cutover plan not found",
    });
  }
  throw error;
}

export const aliasesRouter = createTRPCRouter({
  list: forwardingProcedure.query(({ ctx }) => listAliases(ctx.team.id)),
  listDestinations: forwardingProcedure.query(({ ctx }) =>
    listForwardingDestinations(ctx.team.id),
  ),
  createDestination: forwardingAdminProcedure
    .input(z.object({ email: z.string().email() }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await createForwardingDestination(ctx.team.id, input.email);
      } catch (error) {
        return rethrow(error);
      }
    }),
  verifyDestination: forwardingAdminProcedure
    .input(
      z.object({ id: z.string().cuid(), token: z.string().min(16).max(128) }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        return await verifyForwardingDestination(
          ctx.team.id,
          input.id,
          input.token,
        );
      } catch (error) {
        return rethrow(error);
      }
    }),
  rotateDestinationVerification: forwardingAdminProcedure
    .input(z.object({ id: z.string().cuid() }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await rotateForwardingDestinationVerification(
          ctx.team.id,
          input.id,
        );
      } catch (error) {
        return rethrow(error);
      }
    }),
  revokeDestination: forwardingAdminProcedure
    .input(z.object({ id: z.string().cuid() }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await revokeForwardingDestination(ctx.team.id, input.id);
      } catch (error) {
        return rethrow(error);
      }
    }),
  create: forwardingAdminProcedure
    .input(
      z.object({
        address: z.string().email(),
        destinationIds: z
          .array(z.string().cuid())
          .min(1)
          .max(MAX_DESTINATIONS_PER_ALIAS),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        return await createAlias(
          ctx.team.id,
          input.address,
          input.destinationIds,
        );
      } catch (error) {
        return rethrow(error);
      }
    }),
  importCsv: forwardingAdminProcedure
    .input(
      z.object({
        csv: z
          .string()
          .min(1)
          .max(5 * 1024 * 1024),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        return await importAliasesFromCsv(ctx.team.id, input.csv);
      } catch (error) {
        return rethrow(error);
      }
    }),
  listMxCutoverPlans: forwardingProcedure.query(({ ctx }) =>
    listMxCutoverPlans(ctx.team.id),
  ),
  inspectMxCutoverPlan: forwardingProcedure
    .input(z.object({ id: z.string().cuid() }))
    .query(({ ctx, input }) => inspectMxCutoverPlan(ctx.team.id, input.id)),
  verifyMxCutoverPlan: forwardingAdminProcedure
    .input(z.object({ id: z.string().cuid() }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await verifyMxCutoverPlan(ctx.team.id, input.id);
      } catch (error) {
        return rethrow(error);
      }
    }),
  createMxCutoverPlan: forwardingAdminProcedure
    .input(
      z.object({
        domain: z.string().min(1).max(253),
        previousMx: z.array(z.string().min(1).max(253)).min(1).max(10),
        candidateMx: z.array(z.string().min(1).max(253)).min(1).max(10),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        return await createMxCutoverPlan(ctx.team.id, input);
      } catch (error) {
        if (error instanceof Error && error.message === "DOMAIN_NOT_FOUND") {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Domain not found",
          });
        }
        throw error;
      }
    }),
  beginMxCutoverParallel: forwardingAdminProcedure
    .input(z.object({ id: z.string().cuid() }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await beginMxCutoverParallel(ctx.team.id, input.id);
      } catch (error) {
        return rethrow(error);
      }
    }),
  activateMxCutover: forwardingAdminProcedure
    .input(z.object({ id: z.string().cuid() }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await activateMxCutover(ctx.team.id, input.id);
      } catch (error) {
        return rethrow(error);
      }
    }),
  rollbackMxCutover: forwardingAdminProcedure
    .input(z.object({ id: z.string().cuid() }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await rollbackMxCutover(ctx.team.id, input.id);
      } catch (error) {
        return rethrow(error);
      }
    }),
});
