export function uniqueMailboxRecipients(
  addresses: string[],
  mailboxAddress: string,
) {
  const mailbox = mailboxAddress.trim().toLowerCase();
  const seen = new Set<string>();
  return addresses
    .map((address) => address.trim())
    .filter((address) => {
      const normalized = address.toLowerCase();
      if (!address || normalized === mailbox || seen.has(normalized))
        return false;
      seen.add(normalized);
      return true;
    });
}

export function forwardedText(input: {
  text?: string | null;
  from: string;
  to: string[];
  cc: string[];
  subject: string;
  date: Date;
  note?: string;
}) {
  const note = input.note?.trim() || "";
  const header = [
    "---------- Mensagem encaminhada ----------",
    `De: ${input.from}`,
    `Para: ${input.to.join(", ") || "—"}`,
    `Cc: ${input.cc.join(", ") || "—"}`,
    `Assunto: ${input.subject}`,
    `Data: ${input.date.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`,
    "",
  ].join("\n");
  return [note, note ? "" : null, header, input.text ?? ""]
    .filter((part): part is string => part !== null)
    .join("\n");
}
