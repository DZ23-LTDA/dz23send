import type { Metadata } from "next";
import Link from "next/link";
import { TopNav } from "~/components/TopNav";

const REPO_URL = "https://github.com/DZ23-LTDA/dz23send";
const SOURCE_REF = "codex/dz23send-v5-f0";

export const metadata: Metadata = {
  title: "Documentação – DZ23",
  description:
    "Visão geral dos módulos Send, Forward e Mailbox, integrações e evidências operacionais do DZ23.",
  alternates: { canonical: "/docs" },
  openGraph: {
    title: "Documentação – DZ23",
    description:
      "Visão geral dos módulos Send, Forward e Mailbox, integrações e evidências operacionais do DZ23.",
    url: "/docs",
  },
};

const guides = [
  {
    title: "DZ23 Send",
    description:
      "Envio transacional por API REST e SMTP, com outbox durável, estados por destinatário e políticas de quota e supressão.",
    label: "Ver evidências de envio",
  },
  {
    title: "DZ23 Forward",
    description:
      "Aliases, destinos verificados, SRS/ARC e reconciliação de encaminhamento com isolamento por tenant.",
    label: "Ver evidências de encaminhamento",
  },
  {
    title: "DZ23 Mailbox",
    description:
      "Caixas próprias com webmail, IMAP/JMAP, busca, conversas e provisionamento controlado pelo plano.",
    label: "Ver evidências de mailbox",
  },
];

export default function DocsPage() {
  return (
    <main className="min-h-screen bg-sidebar-background text-foreground">
      <TopNav />
      <div className="mx-auto max-w-4xl px-6 py-16">
        <p className="text-sm font-mono text-primary">DZ23 / DOCUMENTAÇÃO</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">
          Integre o e-mail sem perder a operação
        </h1>
        <p className="mt-6 max-w-3xl text-muted-foreground leading-7">
          A documentação pública reúne o caminho de integração e as evidências
          de arquitetura, segurança e operação. Os limites comerciais e a
          disponibilidade de cada módulo dependem da oferta aprovada pela
          DZ23.
        </p>

        <section className="mt-10 grid gap-4 md:grid-cols-3" aria-label="Módulos">
          {guides.map((guide) => (
            <article
              key={guide.title}
              className="flex flex-col rounded-xl border border-border p-5"
            >
              <h2 className="text-lg font-medium">{guide.title}</h2>
              <p className="mt-3 flex-1 text-sm leading-6 text-muted-foreground">
                {guide.description}
              </p>
              <a
                href={`${REPO_URL}/tree/${SOURCE_REF}/docs/dz23`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 text-sm text-primary underline decoration-dotted"
              >
                {guide.label}
              </a>
            </article>
          ))}
        </section>

        <section className="mt-10 rounded-xl border border-primary/30 p-6">
          <h2 className="text-xl font-medium">Primeiros passos</h2>
          <ol className="mt-4 list-decimal space-y-3 pl-5 text-muted-foreground">
            <li>Escolha o módulo e confirme o domínio que será operado.</li>
            <li>
              Siga os guias de DNS, autenticação e transporte no repositório.
            </li>
            <li>
              Valide o ambiente com os scripts e testes versionados antes de
              habilitar tráfego real.
            </li>
          </ol>
          <a
            href={`${REPO_URL}/tree/${SOURCE_REF}/docs/dz23`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-6 inline-flex text-sm text-primary underline decoration-dotted"
          >
            Abrir documentação técnica completa
          </a>
        </section>

        <section className="mt-10 space-y-3">
          <h2 className="text-xl font-medium">Integrações e contratos</h2>
          <p className="text-muted-foreground leading-7">
            Os contratos públicos, exemplos e políticas de segurança devem ser
            conferidos na referência de código publicada. Não use credenciais
            reais em exemplos, fixtures ou issues.
          </p>
          <div className="flex flex-wrap gap-4 text-sm">
            <a
              href={`${REPO_URL}/tree/${SOURCE_REF}/docs/dz23`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline decoration-dotted"
            >
              Arquitetura e operação
            </a>
            <a
              href={`${REPO_URL}/blob/${SOURCE_REF}/docs/dz23/PUBLIC-API.md`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline decoration-dotted"
            >
              API pública
            </a>
            <Link
              href="/legal/source"
              className="text-primary underline decoration-dotted"
            >
              Fonte e licenças
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
