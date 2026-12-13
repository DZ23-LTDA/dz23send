const STALWART_LABEL_PREFIX = "dz23-label-";

export function stalwartLabelKeyword(labelId: string) {
  return `${STALWART_LABEL_PREFIX}${labelId}`;
}

export function mailboxLabelIdFromStalwartKeyword(keyword: string) {
  if (!keyword.startsWith(STALWART_LABEL_PREFIX)) return null;
  const labelId = keyword.slice(STALWART_LABEL_PREFIX.length);
  return labelId || null;
}
