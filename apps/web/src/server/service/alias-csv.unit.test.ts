import { describe, expect, it } from "vitest";
import { parseAliasImportCsv } from "./alias-csv";

describe("alias CSV import", () => {
  it("normalizes, deduplicates and groups destinations", () => {
    const result = parseAliasImportCsv("\uFEFFalias,destination\r\nAlias@Example.Test,Dest@Example.Test\r\nalias@example.test,dest@example.test\n");
    expect(result.rows).toHaveLength(2);
    expect(result.aliases.get("alias@example.test")).toEqual(["dest@example.test"]);
  });

  it("supports quoted CSV fields and escaped quotes before validation", () => {
    expect(() => parseAliasImportCsv('alias,destination\n"alias@example.test","dest@example.test"\n')).not.toThrow();
    expect(() => parseAliasImportCsv('alias,destination\n"alias@example.test,dest@example.test\n')).toThrow("INVALID_ALIAS_IMPORT_UNCLOSED_QUOTE");
  });

  it("rejects malformed headers, rows and addresses", () => {
    expect(() => parseAliasImportCsv("source,destination\na@example.test,b@example.test\n")).toThrow("INVALID_ALIAS_IMPORT_HEADER");
    expect(() => parseAliasImportCsv("alias,destination\na@example.test\n")).toThrow("INVALID_ALIAS_IMPORT_ROW_2");
    expect(() => parseAliasImportCsv("alias,destination\nnot-an-email,b@example.test\n")).toThrow("INVALID_ALIAS_IMPORT_ALIAS");
  });

  it("rejects more than ten destinations for one alias", () => {
    const rows = Array.from({ length: 11 }, (_, index) => `a@example.test,d${index}@example.test`).join("\n");
    expect(() => parseAliasImportCsv(`alias,destination\n${rows}\n`)).toThrow("ALIAS_IMPORT_TOO_MANY_DESTINATIONS_12");
  });
});
