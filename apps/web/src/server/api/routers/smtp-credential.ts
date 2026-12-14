import { z } from "zod";

import { createTRPCRouter, teamAdminProcedure } from "~/server/api/trpc";
import {
  createSmtpCredential,
  listSmtpCredentials,
  revokeSmtpCredential,
} from "~/server/service/smtp-credential-service";

export const smtpCredentialRouter = createTRPCRouter({
  create: teamAdminProcedure
    .input(z.object({ name: z.string().trim().min(1).max(100) }))
    .mutation(async ({ ctx, input }) => {
      const result = await createSmtpCredential({ teamId: ctx.team.id, name: input.name });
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
      const result = await revokeSmtpCredential({ id: input.id, teamId: ctx.team.id });
      return { revoked: result.count === 1 };
    }),
});
