import { z } from "zod/v3";

import { createTRPCRouter, teamAdminProcedure } from "~/server/api/trpc";
import { appendAuditLog } from "~/server/service/audit-log";
import {
  createSmtpCredential,
  listSmtpCredentials,
  revokeSmtpCredential,
  type SmtpCredentialStore,
} from "~/server/service/smtp-credential-service";

export const smtpCredentialRouter = createTRPCRouter({
  create: teamAdminProcedure
    .input(z.object({ name: z.string().trim().min(1).max(100) }))
    .mutation(async ({ ctx, input }) => {
      const result = await ctx.db.$transaction(async (tx) => {
        const created = await createSmtpCredential({
          teamId: ctx.team.id,
          name: input.name,
          store: tx as unknown as SmtpCredentialStore,
        });
        await appendAuditLog(tx, {
          teamId: ctx.team.id,
          actorUserId: Number(ctx.session.user.id),
          action: "SMTP_CREDENTIAL_CREATED",
          resourceType: "SmtpCredential",
          resourceId: created.credential.id,
          before: null,
          after: {
            name: created.credential.name,
            username: created.credential.username,
            revokedAt: null,
          },
          details: {
            name: created.credential.name,
            username: created.credential.username,
          },
        });
        return created;
      });
      return {
        username: result.credential.username,
        secret: result.secret,
        id: result.credential.id,
        name: result.credential.name,
      };
    }),

  list: teamAdminProcedure.query(async ({ ctx }) => {
    return listSmtpCredentials(ctx.team.id);
  }),

  revoke: teamAdminProcedure
    .input(z.object({ id: z.string().cuid() }))
    .mutation(async ({ ctx, input }) => {
      const result = await ctx.db.$transaction(async (tx) => {
        const revoked = await revokeSmtpCredential({
          id: input.id,
          teamId: ctx.team.id,
          store: tx as unknown as SmtpCredentialStore,
        });
        if (revoked.count === 1) {
          await appendAuditLog(tx, {
            teamId: ctx.team.id,
            actorUserId: Number(ctx.session.user.id),
            action: "SMTP_CREDENTIAL_REVOKED",
            resourceType: "SmtpCredential",
            resourceId: input.id,
            before: { revokedAt: null },
            after: { revoked: true },
          });
        }
        return revoked;
      });
      return { revoked: result.count === 1 };
    }),
});
