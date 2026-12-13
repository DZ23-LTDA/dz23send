import type { PrismaClient } from "@prisma/client";
import {
  reconcilePersistedDkimKeys,
  type PersistedDkimKey,
} from "./rspamd-dkim-materializer";
import type { RspamdSyncResult } from "./rspamd-dkim-sync";

type DkimRuntimeDb = Pick<PrismaClient, "dkimKey">;

/**
 * Tenant-scoped persistence boundary for the Rspamd signer.
 * The master key is supplied by the caller's secret boundary and is never
 * read from process.env or returned by this function.
 */
export async function reconcileTeamDkimKeys(
  db: DkimRuntimeDb,
  rootDir: string,
  teamId: number,
  masterKey: string,
): Promise<RspamdSyncResult[]> {
  if (!Number.isSafeInteger(teamId) || teamId <= 0) {
    throw new Error("Invalid DKIM team");
  }

  const rows = await db.dkimKey.findMany({
    where: { teamId },
    include: { domain: { select: { name: true } } },
    orderBy: [{ domainId: "asc" }, { version: "asc" }],
  });

  const records: PersistedDkimKey[] = rows.map(({ domain, ...row }) => ({
    ...row,
    domain: domain.name,
  }));

  return reconcilePersistedDkimKeys(rootDir, records, masterKey);
}
