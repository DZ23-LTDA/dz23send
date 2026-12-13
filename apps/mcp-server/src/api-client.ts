type JsonRecord = Record<string, unknown>;

export async function getDz23ApiJson(
  baseUrl: string,
  path: string,
  apiKey: string,
  fetcher: typeof fetch = fetch,
): Promise<unknown> {
  const url = new URL(path, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`);
  const response = await fetcher(url, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });

  if (!response.ok) {
    // Do not forward arbitrary upstream response bodies to the MCP client.
    throw new Error(`DZ23 API request failed with status ${response.status}`);
  }

  return response.json() as Promise<JsonRecord | JsonRecord[]>;
}
