import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createTRPCRouter, teamAdminProcedure, teamProcedure } from "~/server/api/trpc";
import {
  createAlias,
  createForwardingDestination,
  listAliases,
  verifyForwardingDestination,
} from "~/server/service/alias-service";

function rethrow(error: unknown): never {
  if (error instanceof Error && error.message === "INVALID_DESTINATION_VERIFICATION") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid destination verification" });
  }
  if (error instanceof Error && error.message === "DESTINATIONS_NOT_VERIFIED") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "All destinations must be verified" });
  }
  throw error;
}

export const aliasesRouter = createTRPCRouter({
  list: teamProcedure.query(({ ctx }) => listAliases(ctx.team.id)),
  createDestination: teamAdminProcedure
    .input(z.object({ email: z.string().email() }))
    .mutation(({ ctx, input }) => createForwardingDestination(ctx.team.id, input.email)),
  verifyDestination: teamAdminProcedure
    .input(z.object({ id: z.string().cuid(), token: z.string().min(16).max(128) }))
    .mutation(async ({ ctx, input }) => {
      try { return await verifyForwardingDestination(ctx.team.id, input.id, input.token); } catch (error) { return rethrow(error); }
    }),
  create: teamAdminProcedure
    .input(z.object({ address: z.string().email(), destinationIds: z.array(z.string().cuid()).min(1).max(10) }))
    .mutation(async ({ ctx, input }) => {
      try { return await createAlias(ctx.team.id, input.address, input.destinationIds); } catch (error) { return rethrow(error); }
    }),
});
