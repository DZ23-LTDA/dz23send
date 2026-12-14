const COMBINING_MARKS = /\p{M}/gu;
const TOKEN_PATTERN = /[\p{L}\p{N}]+/gu;

function singularize(token: string) {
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

export function mailboxSearchText(input: {
  from?: string | null;
  subject?: string | null;
  text?: string | null;
}) {
  return normalizeMailboxSearchText(
    [input.from, input.subject, input.text].filter(Boolean).join(" "),
  );
}
