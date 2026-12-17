import type { PrismaClient } from "@prisma/client";
import {
  reconcileAndVerifyTeamDkimKeys,
  type RspamdRefreshBoundary,
} from "./rspamd-dkim-reloader";

type ReconciliationDb = Pick<PrismaClient, "dkimKey">;

export async function reconcileAllActiveDkimKeys(
  db: ReconciliationDb,
  rootDir: string,
  masterKey: string,
  reloader: RspamdRefreshBoundary,
) {
  const teams = await db.dkimKey.findMany({
    where: { state: "ACTIVE" },
    select: { teamId: true },
    distinct: ["teamId"],
    orderBy: { teamId: "asc" },
  });

  const results = [];
  for (const { teamId } of teams) {
    results.push(
      await reconcileAndVerifyTeamDkimKeys(
        db,
        rootDir,
        teamId,
        masterKey,
        reloader,
      ),
    );
  }
  return results;
}
