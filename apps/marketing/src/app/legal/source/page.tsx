import type { Metadata } from "next";
import Link from "next/link";
import { TopNav } from "~/components/TopNav";

const REPO_URL = "https://github.com/DZ23-LTDA/dz23send";
const SOURCE_REF = "codex/dz23send-v5-f0";

export const metadata: Metadata = {
  title: "Fonte correspondente – DZ23",
  description:
    "Como obter o código-fonte correspondente e os avisos de licença do DZ23SEND.",
  alternates: { canonical: "/legal/source" },
  openGraph: {
    title: "Fonte correspondente – DZ23",
    description:
      "Como obter o código-fonte correspondente e os avisos de licença do DZ23SEND.",
    url: "/legal/source",
  },
};

export default function SourcePage() {
  return (
    <main className="min-h-screen bg-sidebar-background text-foreground">
      <TopNav />
      <div className="mx-auto max-w-3xl px-6 py-16">
        <p className="text-sm font-mono text-primary">DZ23 / LICENÇAS</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">
          Fonte correspondente
        </h1>
        <p className="mt-6 text-muted-foreground leading-7">
          O código-fonte do DZ23SEND e os materiais necessários para construir a
          distribuição publicada ficam disponíveis no repositório público da
          DZ23. Esta página identifica a referência de código mantida para a
          oferta atual e centraliza os avisos de licença.
        </p>

        <section className="mt-10 rounded-xl border border-primary/30 p-6">
          <h2 className="text-xl font-medium">Referência da distribuição</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex flex-col gap-1 sm:flex-row sm:gap-3">
              <dt className="font-medium text-foreground">Repositório</dt>
              <dd>
                <a
                  href={REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline decoration-dotted"
                >
                  github.com/DZ23-LTDA/dz23send
                </a>
              </dd>
            </div>
            <div className="flex flex-col gap-1 sm:flex-row sm:gap-3">
              <dt className="font-medium text-foreground">Referência</dt>
              <dd className="font-mono text-muted-foreground">{SOURCE_REF}</dd>
            </div>
            <div className="flex flex-col gap-1 sm:flex-row sm:gap-3">
              <dt className="font-medium text-foreground">Licença principal</dt>
              <dd>
                AGPL-3.0, sujeita à matriz de componentes e aos avisos
                aplicáveis.
              </dd>
            </div>
          </dl>
        </section>

        <section className="mt-8 space-y-3">
          <h2 className="text-xl font-medium">Materiais</h2>
          <ul className="list-disc space-y-2 pl-5 text-muted-foreground">
            <li>
              <a
                href={`${REPO_URL}/blob/${SOURCE_REF}/LICENSE`}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-dotted"
              >
                Licença do projeto
              </a>
            </li>
            <li>
              <a
                href={`${REPO_URL}/tree/${SOURCE_REF}/docs/dz23`}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-dotted"
              >
                Documentação de arquitetura, operação e licenças
              </a>
            </li>
            <li>
              <a
                href={`${REPO_URL}/tree/${SOURCE_REF}/scripts`}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-dotted"
              >
                Scripts de build e verificação do repositório
              </a>
            </li>
          </ul>
        </section>

        <section className="mt-8 space-y-3">
          <h2 className="text-xl font-medium">Componentes de terceiros</h2>
          <p className="text-muted-foreground leading-7">
            Imagens de runtime, dependências e componentes de infraestrutura
            podem possuir licenças próprias. Consulte a matriz SPDX versionada
            antes de redistribuir uma imagem ou pacote e preserve os avisos
            correspondentes.
          </p>
          <a
            href={`${REPO_URL}/blob/${SOURCE_REF}/docs/dz23/LICENSES-SPDX.md`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex underline decoration-dotted"
          >
            Consultar matriz SPDX
          </a>
        </section>

        <p className="mt-10 text-sm text-muted-foreground">
          Para solicitar esclarecimentos sobre a fonte, abra uma issue no
          <a
            href={`${REPO_URL}/issues`}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-1 underline decoration-dotted"
          >
            repositório DZ23
          </a>
          . Não inclua tokens, senhas ou dados pessoais.
        </p>

        <Link
          href="/"
          className="mt-8 inline-flex text-sm text-primary underline decoration-dotted"
        >
          Voltar para a página inicial
        </Link>
      </div>
    </main>
  );
}
