import { TRPCError } from "@trpc/server";
import { z } from "zod/v3";

import { createTRPCRouter, teamAdminProcedure } from "~/server/api/trpc";
import { exportAuditLog, exportAuditLogPage } from "~/server/service/audit-log";

export const auditLogRouter = createTRPCRouter({
  export: teamAdminProcedure.query(async ({ ctx }) => {
    try {
      return await exportAuditLog(ctx.team.id);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "AUDIT_LOG_EXPORT_TOO_LARGE"
      ) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Audit export exceeds the maximum supported size",
        });
      }
      if (
        error instanceof Error &&
        error.message.startsWith("AUDIT_LOG_INTEGRITY_FAILURE:")
      ) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Audit log integrity verification failed",
        });
      }
      throw error;
    }
  }),
  exportPage: teamAdminProcedure
    .input(
      z
        .object({
          cursor: z
            .string()
            .regex(/^[1-9][0-9]*$/)
            .nullable()
            .optional(),
          limit: z.number().int().min(1).max(1_000).optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      try {
        return await exportAuditLogPage(ctx.team.id, input);
      } catch (error) {
        if (
          error instanceof Error &&
          error.message.startsWith("AUDIT_LOG_EXPORT_CURSOR_INVALID")
        ) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Invalid audit export cursor",
          });
        }
        if (
          error instanceof Error &&
          error.message === "AUDIT_LOG_EXPORT_PAGE_SIZE_INVALID"
        ) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Invalid audit export page size",
          });
        }
        if (
          error instanceof Error &&
          error.message.startsWith("AUDIT_LOG_INTEGRITY_FAILURE:")
        ) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Audit log integrity verification failed",
          });
        }
        throw error;
      }
    }),
});
