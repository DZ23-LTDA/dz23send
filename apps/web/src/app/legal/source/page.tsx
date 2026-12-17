import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Código-fonte | DZ23SEND",
  description: "Origem, commit servido e instruções de reprodução do DZ23SEND.",
};

const repositoryUrl = "https://github.com/DZ23-LTDA/dz23send";
const servedSha = process.env.NEXT_PUBLIC_GIT_SHA?.trim() || "unknown";
const commitUrl =
  servedSha === "unknown"
    ? repositoryUrl
    : `${repositoryUrl}/commit/${servedSha}`;

export default function SourceOfferPage() {
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-6 py-16 text-foreground">
      <p className="text-sm font-medium uppercase tracking-[0.2em] text-muted-foreground">
        DZ23SEND / Transparência
      </p>
      <h1 className="mt-4 text-4xl font-semibold tracking-tight">
        Código-fonte e reprodução
      </h1>
      <p className="mt-6 text-lg leading-8 text-muted-foreground">
        Esta página identifica o repositório público e o commit usado para
        construir a versão servida. Ela não substitui análise jurídica nem
        altera os termos das licenças dos componentes utilizados.
      </p>

      <section className="mt-10 space-y-6 rounded-xl border border-border bg-background p-6">
        <div>
          <h2 className="font-semibold">Código correspondente</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Repositório:{" "}
            <a
              className="underline underline-offset-4"
              href={repositoryUrl}
              rel="noreferrer"
              target="_blank"
            >
              {repositoryUrl}
            </a>
          </p>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Commit servido:{" "}
            <a
              className="font-mono underline underline-offset-4"
              href={commitUrl}
              rel="noreferrer"
              target="_blank"
            >
              {servedSha}
            </a>
          </p>
        </div>

        <div>
          <h2 className="font-semibold">Reprodução controlada</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            O checkout do commit acima contém os scripts, lockfile, Dockerfile,
            migrações e documentação necessários para revisão e reprodução.
            Dependências devem ser obtidas somente durante o build controlado; o
            runtime da imagem publicada não baixa pacotes.
          </p>
        </div>

        <div>
          <h2 className="font-semibold">Notices e licenças</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            O inventário técnico está em{" "}
            <a
              className="underline underline-offset-4"
              href={`${repositoryUrl}/blob/${servedSha === "unknown" ? "main" : servedSha}/docs/dz23/LICENSES-SPDX.md`}
              rel="noreferrer"
              target="_blank"
            >
              docs/dz23/LICENSES-SPDX.md
            </a>
            . A seleção de edição, notices e qualquer obrigação de corresponding
            source ainda depende da decisão e revisão apropriadas antes do
            lançamento comercial.
          </p>
        </div>
      </section>
    </main>
  );
}
