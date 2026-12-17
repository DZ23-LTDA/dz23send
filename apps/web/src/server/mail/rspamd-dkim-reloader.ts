import type { PrismaClient } from "@prisma/client";
import {
  chmod,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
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

type FileSnapshot = {
  path: string;
  contents?: Buffer;
  mode?: number;
};

async function snapshotFiles(paths: string[]): Promise<FileSnapshot[]> {
  return Promise.all(
    [...new Set(paths)].map(async (path) => {
      try {
        const [contents, metadata] = await Promise.all([
          readFile(path),
          stat(path),
        ]);
        return { path, contents, mode: metadata.mode & 0o777 };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          return { path };
        }
        throw error;
      }
    }),
  );
}

async function listFiles(directory: string): Promise<string[]> {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    const files: string[] = [];
    for (const entry of entries) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        files.push(...(await listFiles(path)));
      } else if (entry.isFile()) {
        files.push(path);
      }
    }
    return files;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

async function restoreFiles(snapshots: FileSnapshot[]) {
  for (const snapshot of snapshots) {
    if (snapshot.contents === undefined) {
      await rm(snapshot.path, { force: true });
      continue;
    }
    await writeFile(snapshot.path, snapshot.contents, { mode: snapshot.mode });
    if (snapshot.mode !== undefined) {
      await chmod(snapshot.path, snapshot.mode);
    }
  }
}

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
  const snapshots = await snapshotFiles([
    `${rootDir}/dkim_selectors.map`,
    `${rootDir}/dkim_paths.map`,
    ...(await listFiles(`${rootDir}/dkim`)),
  ]);
  try {
    const files = await reconcileTeamDkimKeys(db, rootDir, teamId, masterKey);
    const knownPaths = new Set(snapshots.map(({ path }) => path));
    for (const { keyPath } of files) {
      if (!knownPaths.has(keyPath)) {
        snapshots.push({ path: keyPath });
      }
    }
    await reloader.refresh();
    if (!(await reloader.healthcheck())) {
      throw new Error("Rspamd healthcheck failed after refresh");
    }

    return { syncedKeys: files.length, files, refreshed: true };
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : "unknown refresh error";
    try {
      await restoreFiles(snapshots);
    } catch (rollbackError) {
      const rollbackDetail =
        rollbackError instanceof Error
          ? rollbackError.message
          : "unknown rollback error";
      throw new Error(
        `Rspamd DKIM apply failed closed: ${detail}; rollback failed: ${rollbackDetail}`,
        { cause: error },
      );
    }
    throw new Error(`Rspamd DKIM apply failed closed: ${detail}`, {
      cause: error,
    });
  }
}
