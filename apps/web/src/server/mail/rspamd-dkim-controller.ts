import type { RspamdRefreshBoundary } from "./rspamd-dkim-reloader";

export type RspamdControllerOptions = {
  baseUrl: string;
  password?: string;
  timeoutMs?: number;
  allowedHosts?: readonly string[];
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
  if (
    url.protocol === "http:" &&
    !["localhost", "127.0.0.1", "::1", "rspamd"].includes(url.hostname)
  ) {
    throw new Error(
      "Rspamd controller HTTP URL must target a local/internal host",
    );
  }
  return url;
}

/**
 * Deployment adapter for the Rspamd controller worker.
 *
 * DKIM selector/path files are Rspamd file maps. Rspamd watches file maps and
 * refreshes them without a process restart; the post-write controller request
 * is therefore a runtime visibility/acceptance boundary, not a destructive
 * process reload. The caller still performs healthcheck after this step.
 */
export function createRspamdDkimControllerBoundary(
  options: RspamdControllerOptions,
): RspamdRefreshBoundary {
  const baseUrl = assertControllerUrl(options.baseUrl);
  const timeoutMs = options.timeoutMs ?? 5_000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 60_000) {
    throw new Error(
      "Rspamd controller timeout must be an integer between 100 and 60000 ms",
    );
  }
  const allowedHosts = options.allowedHosts ?? [
    "localhost",
    "127.0.0.1",
    "::1",
    "rspamd",
  ];
  if (!allowedHosts.includes(baseUrl.hostname)) {
    throw new Error("Rspamd controller host is not allowlisted");
  }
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
    async refresh() {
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
