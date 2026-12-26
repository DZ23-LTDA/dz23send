const SENSITIVE_KEY =
  /(?:password|passwd|secret|token|authorization|cookie|api[-_]?key|private[-_]?key|access[-_]?key|refresh[-_]?token|session|credential|card|cvv|iban|pix|bank|email|phone|address|body|html|text|content|subject)/i;
const INLINE_SECRET =
  /((?:bearer|basic)\s+)[^\s,;]+|((?:api[-_]?key|token|secret|password|authorization)\s*[:=]\s*)(?:(?:bearer|basic)\s+)?[^\s,;]+/gi;
const INLINE_EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const INLINE_IBAN = /\b[A-Z]{2}\d{2}(?:[ -]?[A-Z0-9]){11,30}\b/gi;
const INLINE_CARD = /(?<!\d)(?:\d[ -]?){13,19}(?!\d)/g;
const INLINE_PHONE =
  /(?<!\d)(?:\+?55[ -]*)?(?:\(\d{2}\)[ -]*|\d{2}[ -]*)?9?\d{4}[ -]?\d{4}(?!\d)/g;
const MAX_TEXT = 240;

function safeText(value: string) {
  return value
    .replace(
      INLINE_SECRET,
      (_match, scheme, assignment) => `${scheme ?? assignment}[REDACTED]`,
    )
    .replace(INLINE_EMAIL, "[REDACTED_EMAIL]")
    .replace(INLINE_IBAN, "[REDACTED_IBAN]")
    .replace(INLINE_CARD, "[REDACTED_CARD]")
    .replace(INLINE_PHONE, "[REDACTED_PHONE]")
    .slice(0, MAX_TEXT);
}

export function sanitizeLogValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[TRUNCATED]";
  if (value === null || typeof value === "number" || typeof value === "boolean")
    return value;
  if (typeof value === "string") return safeText(value);
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) return sanitizeError(value);
  if (Array.isArray(value))
    return value.slice(0, 50).map((item) => sanitizeLogValue(item, depth + 1));
  if (typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value))
      result[key] = SENSITIVE_KEY.test(key)
        ? "[REDACTED]"
        : sanitizeLogValue(item, depth + 1);
    return result;
  }
  return typeof value;
}

export function sanitizeError(error: unknown) {
  if (!(error instanceof Error)) return { type: typeof error };
  const result: Record<string, unknown> = {
    type: error.name,
    message: safeText(error.message),
  };
  const code = (error as Error & { code?: unknown }).code;
  if (typeof code === "string") result.code = safeText(code);
  if (process.env.NODE_ENV !== "production" && error.stack)
    result.stack = safeText(error.stack);
  return result;
}

export function safeErrorDetails(error: unknown) {
  return sanitizeLogValue(error);
}

export function safeErrorMessage(error: unknown) {
  return safeText(error instanceof Error ? error.message : String(error));
}

/** Return only non-sensitive URL metadata suitable for structured logs. */
export function safeUrlLogContext(value: string) {
  try {
    const parsed = new URL(value);
    return { protocol: parsed.protocol, host: parsed.hostname };
  } catch {
    return { protocol: "unknown", host: "[INVALID_URL]" };
  }
}
