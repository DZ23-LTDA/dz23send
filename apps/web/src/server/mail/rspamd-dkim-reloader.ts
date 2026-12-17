import type { PrismaClient } from "@prisma/client";
import { reconcileTeamDkimKeys } from "./rspamd-dkim-runtime";
import type { RspamdSyncResult } from "./rspamd-dkim-sync";

export type RspamdRefreshBoundary = {
  /** Confirm that the file-map update is visible to the runtime boundary. */
  refresh(): Promise<void>;
  healthcheck(): Promise<boolean>;
};

export type RspamdDkimApplyResult = {
  syncedKeys: number;
  files: RspamdSyncResult[];
  refreshed: true;
};

/**
 * Fail-closed orchestration boundary. The concrete refresh/healthcheck
 * implementation belongs to the deployment adapter (Docker/systemd/etc.).
 */
export async function reconcileAndVerifyTeamDkimKeys(
  db: Pick<PrismaClient, "dkimKey">,
  rootDir: string,
  teamId: number,
  masterKey: string,
  reloader: RspamdRefreshBoundary,
): Promise<RspamdDkimApplyResult> {
  const files = await reconcileTeamDkimKeys(db, rootDir, teamId, masterKey);

  try {
    await reloader.refresh();
    if (!(await reloader.healthcheck())) {
      throw new Error("Rspamd healthcheck failed after refresh");
    }
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : "unknown refresh error";
    throw new Error(`Rspamd DKIM apply failed closed: ${detail}`, {
      cause: error,
    });
  }

  return { syncedKeys: files.length, files, refreshed: true };
}
