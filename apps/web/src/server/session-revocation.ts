import { db } from "~/server/db";

/** Revoke every database-backed session after an identity or permission change. */
export async function revokeUserSessions(userId: number) {
  return db.session.deleteMany({ where: { userId } });
}
