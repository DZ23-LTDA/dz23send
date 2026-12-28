const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const PREVIEW_CSP =
  "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'; frame-src 'none'; object-src 'none'; script-src 'none'; connect-src 'none'";

function decodeUrlEntities(value: string) {
  const decodeCodePoint = (raw: string, radix: number, original: string) => {
    const code = Number.parseInt(raw, radix);
    return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
      ? String.fromCodePoint(code)
      : original;
  };
  return (
    value
      .replace(/&#x([0-9a-f]+);?/gi, (original, code: string) =>
        decodeCodePoint(code, 16, original),
      )
      .replace(/&#([0-9]+);?/g, (original, code: string) =>
        decodeCodePoint(code, 10, original),
      )
      // Browsers resolve these named whitespace entities before interpreting a
      // URL attribute; normalize them before the control/whitespace pass below.
      .replace(/&Tab;/gi, "\t")
      .replace(/&NewLine;/gi, "\n")
      .replace(/&colon;/gi, ":")
  );
}

function isDangerousUrl(value: string) {
  const normalized = decodeUrlEntities(value)
    // eslint-disable-next-line no-control-regex -- strip control and whitespace characters before URL checks.
    .replace(/[\u0000-\u0020]/g, "")
    .toLowerCase();
  return /^(?:javascript|vbscript|data):/.test(normalized);
}

function removeDangerousUrlAttributes(html: string) {
  return html.replace(
    /\s+(href|src|action|formaction|srcset)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (
      match,
      _name: string,
      doubleQuoted?: string,
      singleQuoted?: string,
      unquoted?: string,
    ) => {
      const value = doubleQuoted ?? singleQuoted ?? unquoted ?? "";
      if (
        isDangerousUrl(value) ||
        (value.includes(",") && value.split(",").some(isDangerousUrl))
      ) {
        return "";
      }
      return match;
    },
  );
}

function removeRemoteImageSources(html: string) {
  return html.replace(/<(img|source)\b[^>]*>/gi, (tag) =>
    tag.replace(/\s+(src|srcset)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, ""),
  );
}

/**
 * Email HTML is untrusted content. The iframe is sandboxed by the caller, but
 * we also apply defense in depth here so the document cannot execute scripts,
 * submit forms, embed active content, or make network requests.
 */
function sanitizeEmailHtml(html: string): string {
  const sanitized = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(
      /<\s*(script|iframe|frame|frameset|object|embed|applet|form|base|meta|svg|math|link|style)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
      "",
    )
    .replace(
      /<\s*(script|iframe|frame|frameset|object|embed|applet|form|base|meta|svg|math|link|style)\b[^>]*\/?>/gi,
      "",
    )
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s+style\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, (match) =>
      /url\s*\(|@import|expression\s*\(/i.test(match) ? "" : match,
    );
  return removeRemoteImageSources(removeDangerousUrlAttributes(sanitized));
}

function addPreviewCsp(html: string): string {
  const csp = `<meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}">`;
  const head = /<head\b[^>]*>/i;
  if (head.test(html)) {
    return html.replace(head, (match) => `${match}${csp}`);
  }

  return `<!doctype html><html><head>${csp}</head><body>${html}</body></html>`;
}

/**
 * Builds the srcDoc for the sandboxed email preview iframe. Emails sent with
 * only a `text` body have no html, so the plain text is escaped and wrapped
 * in a minimal document instead of rendering an empty preview.
 */
export function getEmailPreviewSrcDoc(
  html: string | null | undefined,
  text: string | null | undefined,
): string | null {
  if (html) {
    return addPreviewCsp(sanitizeEmailHtml(html));
  }

  if (text) {
    return addPreviewCsp(
      `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"><pre style="margin:0;padding:16px;font-family:ui-sans-serif,system-ui,sans-serif;font-size:14px;line-height:1.5;white-space:pre-wrap;word-break:break-word;color:#0f172a">${escapeHtml(text)}</pre></body></html>`,
    );
  }

  return null;
}
