import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Status | DZ23SEND",
  description: "Estado operacional declarado do piloto DZ23SEND.",
};

const services = [
  {
    name: "Send",
    state: "Operação controlada",
    detail:
      "API/SMTP e eventos dependem da configuração e da verificação do domínio.",
  },
  {
    name: "Forward",
    state: "Operação controlada",
    detail: "Encaminhamento e aliases dependem de MX, regras e reconciliação.",
  },
  {
    name: "Mailbox",
    state: "Operação controlada",
    detail: "Webmail, IMAP/JMAP e busca dependem da caixa provisionada.",
  },
  {
    name: "MCP",
    state: "Tenant-scoped",
    detail: "Acesso por chave, com permissões, confirmação e auditoria.",
  },
] as const;

export default function StatusPage() {
  return (
    <main className="mx-auto min-h-screen max-w-4xl px-6 py-16 text-slate-900">
      <header className="mb-10">
        <p className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-violet-700">
          DZ23SEND
        </p>
        <h1 className="text-4xl font-semibold tracking-tight">
          Status operacional
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-slate-600">
          Esta página informa o estado declarado do piloto. Não substitui os
          eventos por destinatário nem promete aceite remoto ou Inbox.
        </p>
      </header>

      <section aria-labelledby="services-heading">
        <h2 id="services-heading" className="sr-only">
          Serviços
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {services.map((service) => (
            <article
              key={service.name}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-lg font-semibold">{service.name}</h3>
                <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
                  {service.state}
                </span>
              </div>
              <p className="mt-3 text-sm leading-6 text-slate-600">
                {service.detail}
              </p>
            </article>
          ))}
        </div>
      </section>

      <footer className="mt-10 border-t border-slate-200 pt-6 text-sm leading-6 text-slate-600">
        <p>
          Última atualização: declaração estática do projeto. Incidentes devem
          ser avaliados com o runbook e com evidência de logs sanitizados.
        </p>
        <a
          className="mt-2 inline-block font-medium text-violet-700 underline"
          href="/.well-known/security.txt"
        >
          Reportar vulnerabilidade
        </a>
      </footer>
    </main>
  );
}
