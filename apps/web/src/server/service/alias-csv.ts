const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+$/;
const MAX_FIELD_BYTES = 320;
const MAX_IMPORT_ROWS = 10_000;

export type AliasImportRow = {
  alias: string;
  destination: string;
};

export type AliasImport = {
  rows: AliasImportRow[];
  aliases: Map<string, string[]>;
};

function normalizeEmail(value: string, field: "alias" | "destination"): string {
  const normalized = value.trim().toLowerCase();
  if (!normalized || !EMAIL_RE.test(normalized) || Buffer.byteLength(normalized, "utf8") > MAX_FIELD_BYTES) {
    throw new Error(`INVALID_ALIAS_IMPORT_${field.toUpperCase()}`);
  }
  return normalized;
}

function parseCsvRecords(input: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (quoted) {
      if (character === '"' && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === ",") {
      record.push(field);
      field = "";
    } else if (character === "\n") {
      record.push(field.endsWith("\r") ? field.slice(0, -1) : field);
      records.push(record);
      record = [];
      field = "";
    } else {
      field += character;
    }
  }
  if (quoted) throw new Error("INVALID_ALIAS_IMPORT_UNCLOSED_QUOTE");
  if (field.length > 0 || record.length > 0) {
    record.push(field.endsWith("\r") ? field.slice(0, -1) : field);
    records.push(record);
  }
  return records;
}

export function parseAliasImportCsv(input: string): AliasImport {
  if (Buffer.byteLength(input, "utf8") > 5 * 1024 * 1024) throw new Error("ALIAS_IMPORT_TOO_LARGE");
  const records = parseCsvRecords(input.replace(/^\uFEFF/, ""));
  const header = records.shift();
  if (!header || header.length !== 2 || header[0]?.trim().toLowerCase() !== "alias" || header[1]?.trim().toLowerCase() !== "destination") {
    throw new Error("INVALID_ALIAS_IMPORT_HEADER");
  }
  if (records.length === 0) throw new Error("EMPTY_ALIAS_IMPORT");
  if (records.length > MAX_IMPORT_ROWS) throw new Error("ALIAS_IMPORT_TOO_MANY_ROWS");

  const aliases = new Map<string, string[]>();
  const rows: AliasImportRow[] = [];
  for (const [index, record] of records.entries()) {
    if (record.length !== 2) throw new Error(`INVALID_ALIAS_IMPORT_ROW_${index + 2}`);
    const alias = normalizeEmail(record[0] ?? "", "alias");
    const destination = normalizeEmail(record[1] ?? "", "destination");
    const destinations = aliases.get(alias) ?? [];
    if (!destinations.includes(destination)) destinations.push(destination);
    if (destinations.length > 10) throw new Error(`ALIAS_IMPORT_TOO_MANY_DESTINATIONS_${index + 2}`);
    aliases.set(alias, destinations);
    rows.push({ alias, destination });
  }
  return { rows, aliases };
}
