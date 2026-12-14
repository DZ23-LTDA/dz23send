import { TRPCError } from "@trpc/server";

import { createTRPCRouter, teamAdminProcedure } from "~/server/api/trpc";
import { exportAuditLog } from "~/server/service/audit-log";

export const auditLogRouter = createTRPCRouter({
  export: teamAdminProcedure.query(async ({ ctx }) => {
    try {
      return await exportAuditLog(ctx.team.id);
    } catch (error) {
      if (error instanceof Error && error.message === "AUDIT_LOG_EXPORT_TOO_LARGE") {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Audit export exceeds the maximum supported size",
        });
      }
      if (error instanceof Error && error.message.startsWith("AUDIT_LOG_INTEGRITY_FAILURE:")) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Audit log integrity verification failed",
        });
      }
      throw error;
    }
  }),
});
