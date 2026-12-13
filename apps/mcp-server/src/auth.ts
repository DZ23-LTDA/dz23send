/**
 * The public API still issues the historical `us_` key shape for compatibility.
 * MCP presents it as a DZ23 API key and delegates tenant authorization to the API.
 */
export const DZ23_API_KEY_PATTERN = /^us_[A-Za-z0-9_-]+_[A-Za-z0-9]+$/;

export function extractBearer(authorization: string | undefined): string {
  const match = authorization?.match(/^Bearer\s+(\S+)$/i);
  if (!match || !DZ23_API_KEY_PATTERN.test(match[1]!)) {
    throw new Error("A valid DZ23 API key is required");
  }
  return match[1]!;
}
