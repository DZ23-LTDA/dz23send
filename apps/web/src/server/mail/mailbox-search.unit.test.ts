import { describe, expect, it } from "vitest";
import {
  mailboxSearchText,
  mailboxSearchTerms,
  normalizeMailboxSearchText,
} from "./mailbox-search";

describe("mailbox search normalization", () => {
  it("matches Portuguese text without accents", () => {
    expect(normalizeMailboxSearchText("Ação rápida")).toContain("acao");
  });

  it("reduces simple Portuguese plurals for bounded fallback search", () => {
    expect(normalizeMailboxSearchText("mensagens novas")).toContain("mensagem");
    expect(
      normalizeMailboxSearchText("ações e informações úteis").split(" "),
    ).toEqual(expect.arrayContaining(["acao", "informacao", "util"]));
  });

  it("builds a searchable projection from envelope and body fields", () => {
    expect(
      mailboxSearchText({
        from: "avisos@example.test",
        to: ["financeiro@example.test"],
        cc: ["juridico@example.test"],
        bcc: ["arquivo@example.test"],
        subject: "Ação confirmada",
        text: "Mensagem recebida",
      }),
    ).toBe(
      "aviso example test financeiro juridico arquivo acao confirmada mensagem recebida",
    );
  });

  it("splits a query into normalized terms for order-independent search", () => {
    expect(mailboxSearchTerms("Mensagens de Ação")).toEqual([
      "mensagem",
      "de",
      "acao",
    ]);
    expect(mailboxSearchTerms("!!!")).toEqual([]);
  });
});
