import type { RspamdReloadBoundary } from "./rspamd-dkim-reloader";

export type RspamdControllerOptions = {
  baseUrl: string;
  password?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

function assertControllerUrl(value: string) {
  const url = new URL(value);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Rspamd controller URL must use HTTP(S)");
  }
  if (url.username || url.password) {
    throw new Error("Rspamd controller URL must not contain credentials");
  }
  return url;
}

/**
 * Deployment adapter for the Rspamd controller worker.
 *
 * DKIM selector/path files are Rspamd file maps. Rspamd watches file maps and
 * refreshes them without a process restart; the post-write controller request
 * is therefore a runtime liveness/acceptance boundary, not a destructive
 * container restart. The caller still performs healthcheck after this step.
 */
export function createRspamdDkimControllerBoundary(
  options: RspamdControllerOptions,
): RspamdReloadBoundary {
  const baseUrl = assertControllerUrl(options.baseUrl);
  const timeoutMs = options.timeoutMs ?? 5_000;
  const fetchImpl = options.fetchImpl ?? fetch;

  async function request(path: "/stat" | "/ping") {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(new URL(path, baseUrl), {
        method: "GET",
        headers: options.password ? { Password: options.password } : undefined,
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`Rspamd controller returned HTTP ${response.status}`);
      }
      return response;
    } finally {
      clearTimeout(timeout);
    }
  }

  return {
    async reload() {
      await request("/stat");
    },
    async healthcheck() {
      try {
        await request("/ping");
        return true;
      } catch {
        return false;
      }
    },
  };
}
