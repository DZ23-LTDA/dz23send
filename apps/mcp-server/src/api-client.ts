type JsonRecord = Record<string, unknown>;

export async function getDz23ApiJson(
  baseUrl: string,
  path: string,
  apiKey: string,
  fetcher: typeof fetch = fetch,
): Promise<unknown> {
  return requestDz23ApiJson(baseUrl, path, apiKey, { method: "GET", fetcher });
}

export async function requestDz23ApiJson(
  baseUrl: string,
  path: string,
  apiKey: string,
  options: {
    method: string;
    body?: unknown;
    idempotencyKey?: string;
    headers?: Record<string, string>;
    fetcher?: typeof fetch;
  },
): Promise<unknown> {
  const url = new URL(path, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`);
  const fetcher = options.fetcher ?? fetch;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    ...options.headers,
  };
  if (options.body !== undefined) headers["content-type"] = "application/json";
  if (options.idempotencyKey)
    headers["idempotency-key"] = options.idempotencyKey;

  const init: RequestInit = { headers };
  if (options.method !== "GET") init.method = options.method;
  if (options.body !== undefined) init.body = JSON.stringify(options.body);
  const response = await fetcher(url, init);

  if (!response.ok) {
    // Do not forward arbitrary upstream response bodies to the MCP client.
    throw new Error(`DZ23 API request failed with status ${response.status}`);
  }

  return response.json() as Promise<JsonRecord | JsonRecord[]>;
}
