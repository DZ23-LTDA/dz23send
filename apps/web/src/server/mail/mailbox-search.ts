const COMBINING_MARKS = /\p{M}/gu;
const TOKEN_PATTERN = /[\p{L}\p{N}]+/gu;

function singularize(token: string) {
  if (token.length > 4 && token.endsWith("oes"))
    return `${token.slice(0, -3)}ao`;
  if (token.length > 5 && token.endsWith("ais"))
    return `${token.slice(0, -3)}al`;
  if (token === "uteis") return "util";
  if (token.length > 4 && token.endsWith("eis"))
    return `${token.slice(0, -3)}el`;
  if (token.length > 4 && token.endsWith("ois"))
    return `${token.slice(0, -3)}ol`;
  if (token.length > 5 && token.endsWith("ens"))
    return `${token.slice(0, -3)}em`;
  if (token.length > 4 && token.endsWith("s")) return token.slice(0, -1);
  return token;
}

export function normalizeMailboxSearchText(value: string) {
  const tokens =
    value
      .normalize("NFD")
      .replace(COMBINING_MARKS, "")
      .toLocaleLowerCase("pt-BR")
      .match(TOKEN_PATTERN) ?? [];

  return [...new Set(tokens.map(singularize))].join(" ");
}

export function mailboxSearchTerms(value: string) {
  return normalizeMailboxSearchText(value).split(" ").filter(Boolean);
}

export function mailboxSearchText(input: {
  from?: string | null;
  subject?: string | null;
  text?: string | null;
  to?: readonly string[] | null;
  cc?: readonly string[] | null;
  bcc?: readonly string[] | null;
}) {
  const parts = [
    input.from,
    input.to,
    input.cc,
    input.bcc,
    input.subject,
    input.text,
  ].flatMap((part) => (Array.isArray(part) ? part : [part]));
  return normalizeMailboxSearchText(
    parts.filter((part): part is string => Boolean(part)).join(" "),
  );
}
