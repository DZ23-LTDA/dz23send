"use client";

import { useState } from "react";
import { api } from "~/trpc/react";
import { Button } from "@usesend/ui/src/button";
import { Card } from "@usesend/ui/src/card";
import { Input } from "@usesend/ui/src/input";
import { H1 } from "@usesend/ui";

export default function AliasesPage() {
  const utils = api.useUtils();
  const { data: aliases, isLoading } = api.aliases.list.useQuery();
  const { data: destinations, isLoading: destinationsLoading } =
    api.aliases.listDestinations.useQuery();
  const createDestination = api.aliases.createDestination.useMutation();
  const verifyDestination = api.aliases.verifyDestination.useMutation();
  const rotateDestination =
    api.aliases.rotateDestinationVerification.useMutation({
      onSuccess: () => utils.aliases.listDestinations.invalidate(),
    });
  const revokeDestination = api.aliases.revokeDestination.useMutation({
    onSuccess: () => {
      void utils.aliases.listDestinations.invalidate();
      void utils.aliases.list.invalidate();
    },
  });
  const createAlias = api.aliases.create.useMutation({
    onSuccess: () => utils.aliases.list.invalidate(),
  });
  const importCsv = api.aliases.importCsv.useMutation({
    onSuccess: (result) => {
      void utils.aliases.list.invalidate();
      setMessage(
        `${result.createdAliases} alias(es) importado(s), ${result.linkedDestinations} destino(s) associado(s).`,
      );
    },
  });
  const { data: cutoverPlans, isLoading: cutoverPlansLoading } =
    api.aliases.listMxCutoverPlans.useQuery();
  const [inspectionId, setInspectionId] = useState<string>();
  const { data: mxInspection, isFetching: mxInspectionLoading } =
    api.aliases.inspectMxCutoverPlan.useQuery(
      { id: inspectionId ?? "" },
      { enabled: Boolean(inspectionId) },
    );
  const verifyMx = api.aliases.verifyMxCutoverPlan.useMutation({
    onSuccess: (result) => {
      void utils.aliases.listMxCutoverPlans.invalidate();
      setMessage(
        result.status === "RESOLVED"
          ? "DNS verificado e resultado persistido no plano."
          : "A verificação DNS foi persistida sem correspondência do candidato.",
      );
    },
  });
  const createCutoverPlan = api.aliases.createMxCutoverPlan.useMutation({
    onSuccess: () => {
      void utils.aliases.listMxCutoverPlans.invalidate();
      setMessage(
        "Plano de cutover criado. A alteração DNS ainda exige execução autorizada.",
      );
    },
  });
  const beginCutover = api.aliases.beginMxCutoverParallel.useMutation({
    onSuccess: () => void utils.aliases.listMxCutoverPlans.invalidate(),
  });
  const activateCutover = api.aliases.activateMxCutover.useMutation({
    onSuccess: () => void utils.aliases.listMxCutoverPlans.invalidate(),
  });
  const rollbackCutover = api.aliases.rollbackMxCutover.useMutation({
    onSuccess: () => void utils.aliases.listMxCutoverPlans.invalidate(),
  });
  const [destinationEmail, setDestinationEmail] = useState("");
  const [verification, setVerification] = useState("");
  const [destinationId, setDestinationId] = useState<string>();
  const [aliasAddress, setAliasAddress] = useState("");
  const [message, setMessage] = useState<string>();
  const [aliasSearch, setAliasSearch] = useState("");
  const [cutoverDomain, setCutoverDomain] = useState("");
  const [previousMx, setPreviousMx] = useState("");
  const [candidateMx, setCandidateMx] = useState("");

  function readableError(error: unknown) {
    const detail = error instanceof Error ? error.message : "Erro inesperado";
    if (detail.includes("sender address is not configured")) {
      return "O remetente do sistema não está configurado. Avise o administrador.";
    }
    if (detail.includes("Invalid destination verification")) {
      return "Token inválido ou expirado. Solicite uma nova verificação.";
    }
    if (detail.includes("already verified")) {
      return "Este destino já foi verificado.";
    }
    return "Não foi possível concluir a operação. Tente novamente.";
  }

  async function addDestination() {
    try {
      const result = await createDestination.mutateAsync({
        email: destinationEmail,
      });
      setDestinationId(result.destination.id);
      void utils.aliases.listDestinations.invalidate();
      setMessage(
        result.verificationToken
          ? `Destino criado. Token de teste local: ${result.verificationToken}`
          : "Destino criado. Verifique o e-mail enviado para concluir a confirmação.",
      );
      setDestinationEmail("");
    } catch (error) {
      setMessage(readableError(error));
    }
  }

  async function verify() {
    if (!destinationId) return;
    try {
      await verifyDestination.mutateAsync({
        id: destinationId,
        token: verification,
      });
      void utils.aliases.listDestinations.invalidate();
      setMessage("Destino verificado. Agora ele pode receber um alias.");
      setVerification("");
    } catch (error) {
      setMessage(readableError(error));
    }
  }

  async function addAlias() {
    if (!destinationId) return;
    try {
      await createAlias.mutateAsync({
        address: aliasAddress,
        destinationIds: [destinationId],
      });
      setAliasAddress("");
      setMessage("Alias criado e associado ao destino verificado.");
    } catch (error) {
      setMessage(readableError(error));
    }
  }

  async function importAliasFile(file: File) {
    try {
      await importCsv.mutateAsync({ csv: await file.text() });
    } catch (error) {
      setMessage(readableError(error));
    }
  }

  async function createCutover() {
    try {
      await createCutoverPlan.mutateAsync({
        domain: cutoverDomain,
        previousMx: previousMx
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean),
        candidateMx: candidateMx
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean),
      });
      setCutoverDomain("");
      setPreviousMx("");
      setCandidateMx("");
    } catch (error) {
      setMessage(readableError(error));
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <H1>Aliases de entrada</H1>
        <p className="text-sm text-muted-foreground">
          Configure recebimento e encaminhamento por organização.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="space-y-3 p-5">
          <h2 className="font-semibold">1. Destino</h2>
          <Input
            aria-label="E-mail de destino"
            type="email"
            placeholder="destino@exemplo.com"
            value={destinationEmail}
            onChange={(event) => setDestinationEmail(event.target.value)}
          />
          <Button
            disabled={!destinationEmail || createDestination.isPending}
            onClick={() => void addDestination()}
          >
            Adicionar destino
          </Button>
        </Card>
        <Card className="space-y-3 p-5">
          <h2 className="font-semibold">2. Verificação</h2>
          <Input
            aria-label="Token de verificação"
            placeholder="Token recebido"
            value={verification}
            onChange={(event) => setVerification(event.target.value)}
          />
          <Button
            disabled={
              !destinationId || !verification || verifyDestination.isPending
            }
            onClick={() => void verify()}
          >
            Verificar destino
          </Button>
        </Card>
        <Card className="space-y-3 p-5">
          <h2 className="font-semibold">3. Alias</h2>
          <Input
            aria-label="Endereço do alias"
            type="email"
            placeholder="suporte@seu-dominio.com"
            value={aliasAddress}
            onChange={(event) => setAliasAddress(event.target.value)}
          />
          <Button
            disabled={!destinationId || !aliasAddress || createAlias.isPending}
            onClick={() => void addAlias()}
          >
            Criar alias
          </Button>
        </Card>
      </div>
      {message ? (
        <p
          role="status"
          aria-live="polite"
          className="text-sm text-muted-foreground"
        >
          {message}
        </p>
      ) : null}
      <Card className="p-5">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-semibold">Aliases configurados</h2>
            <p className="text-sm text-muted-foreground">
              Consulte o endereço, os destinos e o estado de verificação.
            </p>
          </div>
          <Input
            className="w-full sm:max-w-xs"
            aria-label="Buscar aliases"
            placeholder="Buscar alias ou destino"
            value={aliasSearch}
            onChange={(event) => setAliasSearch(event.target.value)}
          />
        </div>
        {isLoading ? (
          <p>Carregando…</p>
        ) : aliases?.length ? (
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full min-w-[42rem] text-sm">
              <caption className="sr-only">
                Aliases de encaminhamento configurados
              </caption>
              <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Alias
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Destino(s)
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Estado
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {aliases
                  .filter((alias) => {
                    const query = aliasSearch.trim().toLowerCase();
                    if (!query) return true;
                    return [
                      alias.address,
                      ...alias.destinations.map(
                        ({ destination }) => destination.email,
                      ),
                    ].some((value) => value.toLowerCase().includes(query));
                  })
                  .map((alias) => {
                    const destinationsText = alias.destinations
                      .map(({ destination }) => destination.email)
                      .join(", ");
                    const allVerified =
                      alias.destinations.length > 0 &&
                      alias.destinations.every(({ destination }) =>
                        Boolean(destination.verifiedAt),
                      );
                    return (
                      <tr key={alias.id} className="align-top">
                        <th
                          scope="row"
                          className="px-4 py-3 text-left font-medium"
                        >
                          {alias.address}
                        </th>
                        <td className="px-4 py-3 text-muted-foreground">
                          {destinationsText || "Sem destino"}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${
                              allVerified
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                : "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                            }`}
                          >
                            {allVerified ? "Verificado" : "Pendente"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
            {!aliases.some((alias) => {
              const query = aliasSearch.trim().toLowerCase();
              return (
                !query ||
                [
                  alias.address,
                  ...alias.destinations.map(
                    ({ destination }) => destination.email,
                  ),
                ].some((value) => value.toLowerCase().includes(query))
              );
            }) ? (
              <p className="p-4 text-sm text-muted-foreground">
                Nenhum alias corresponde à busca.
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Nenhum alias configurado.
          </p>
        )}
      </Card>
      <Card className="space-y-3 p-5">
        <div>
          <h2 className="font-semibold">Importar aliases</h2>
          <p className="text-sm text-muted-foreground">
            CSV UTF-8 com as colunas <code>alias,destination</code>. Os destinos
            precisam estar verificados.
          </p>
        </div>
        <Input
          aria-label="Arquivo CSV de aliases"
          type="file"
          accept=".csv,text/csv"
          disabled={importCsv.isPending}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void importAliasFile(file);
            event.currentTarget.value = "";
          }}
        />
        {importCsv.isPending ? (
          <p role="status" className="text-sm text-muted-foreground">
            Importando aliases…
          </p>
        ) : null}
      </Card>
      <Card className="space-y-4 p-5">
        <div>
          <h2 className="font-semibold">Plano de troca de MX</h2>
          <p className="text-sm text-muted-foreground">
            Registre o MX atual e o candidato antes da mudança no DNS. O DZ23
            não altera DNS automaticamente.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <Input
            aria-label="Domínio do cutover"
            placeholder="seu-dominio.com"
            value={cutoverDomain}
            onChange={(event) => setCutoverDomain(event.target.value)}
          />
          <Input
            aria-label="MX atual"
            placeholder="mx-antigo.exemplo.com"
            value={previousMx}
            onChange={(event) => setPreviousMx(event.target.value)}
          />
          <Input
            aria-label="MX candidato"
            placeholder="mx.dz23.com"
            value={candidateMx}
            onChange={(event) => setCandidateMx(event.target.value)}
          />
        </div>
        <Button
          disabled={
            !cutoverDomain ||
            !previousMx ||
            !candidateMx ||
            createCutoverPlan.isPending
          }
          onClick={() => void createCutover()}
        >
          Criar plano
        </Button>
        {cutoverPlansLoading ? (
          <p className="text-sm text-muted-foreground">Carregando planos…</p>
        ) : cutoverPlans?.length ? (
          <div className="space-y-3">
            {cutoverPlans.map((plan) => (
              <div
                key={plan.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded border p-3"
              >
                <div>
                  <div className="font-medium">{plan.domain}</div>
                  <div className="text-sm text-muted-foreground">
                    {plan.state} · atual: {plan.previousMx.join(", ")} ·
                    candidato: {plan.candidateMx.join(", ")}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    disabled={mxInspectionLoading || verifyMx.isPending}
                    onClick={() => setInspectionId(plan.id)}
                  >
                    {mxInspectionLoading && inspectionId === plan.id
                      ? "Verificando…"
                      : "Verificar DNS"}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={verifyMx.isPending}
                    onClick={() => void verifyMx.mutateAsync({ id: plan.id })}
                  >
                    {verifyMx.isPending ? "Salvando…" : "Salvar verificação"}
                  </Button>
                  {plan.state === "PLANNED" ? (
                    <Button
                      variant="outline"
                      disabled={beginCutover.isPending}
                      onClick={() =>
                        void beginCutover.mutateAsync({ id: plan.id })
                      }
                    >
                      Iniciar paralelo
                    </Button>
                  ) : null}
                  {plan.state === "PARALLEL" ? (
                    <Button
                      variant="outline"
                      disabled={activateCutover.isPending}
                      onClick={() =>
                        void activateCutover.mutateAsync({ id: plan.id })
                      }
                    >
                      Marcar ativo
                    </Button>
                  ) : null}
                  {plan.state === "PARALLEL" || plan.state === "ACTIVE" ? (
                    <Button
                      variant="outline"
                      disabled={rollbackCutover.isPending}
                      onClick={() =>
                        void rollbackCutover.mutateAsync({ id: plan.id })
                      }
                    >
                      Rollback
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
            {mxInspection ? (
              <div
                role="status"
                className="rounded border border-dashed p-3 text-sm"
              >
                <div className="font-medium">
                  DNS observado: {mxInspection.status}
                </div>
                {mxInspection.status === "RESOLVED" ? (
                  <>
                    <div className="text-muted-foreground">
                      MX atual:{" "}
                      {mxInspection.previousMatches ? "confere" : "não confere"}{" "}
                      · candidato:{" "}
                      {mxInspection.candidateMatches
                        ? "confere"
                        : "não confere"}
                    </div>
                    <div className="text-muted-foreground">
                      Registros:{" "}
                      {mxInspection.observedMx
                        .map(
                          (record) =>
                            record.exchange + " (" + record.priority + ")",
                        )
                        .join(", ") || "nenhum"}
                    </div>
                  </>
                ) : (
                  <div className="text-muted-foreground">
                    Nenhum registro MX verificável foi encontrado. Isso não
                    ativa nem altera o plano.
                  </div>
                )}
              </div>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Nenhum plano de cutover.
          </p>
        )}
      </Card>
      <Card className="p-5">
        <h2 className="mb-4 font-semibold">Destinos de encaminhamento</h2>
        {destinationsLoading ? (
          <p>Carregando…</p>
        ) : destinations?.length ? (
          <div className="space-y-3">
            {destinations.map((destination) => (
              <div
                key={destination.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded border p-3"
              >
                <div>
                  <div className="font-medium">{destination.email}</div>
                  <div className="text-sm text-muted-foreground">
                    {destination.verifiedAt
                      ? "Verificado"
                      : "Aguardando verificação"}
                  </div>
                </div>
                <div className="flex gap-2">
                  {!destination.verifiedAt ? (
                    <Button
                      variant="outline"
                      disabled={rotateDestination.isPending}
                      onClick={() => {
                        setDestinationId(destination.id);
                        void rotateDestination
                          .mutateAsync({ id: destination.id })
                          .then(
                            () => setMessage("Novo token enviado por e-mail."),
                            (error) => setMessage(readableError(error)),
                          );
                      }}
                    >
                      Reenviar verificação
                    </Button>
                  ) : null}
                  <Button
                    variant="outline"
                    disabled={revokeDestination.isPending}
                    onClick={() => {
                      void revokeDestination
                        .mutateAsync({ id: destination.id })
                        .then(
                          () => {
                            if (destination.id === destinationId)
                              setDestinationId(undefined);
                            setMessage("Destino revogado.");
                          },
                          (error) => setMessage(readableError(error)),
                        );
                    }}
                  >
                    Revogar
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Nenhum destino cadastrado.
          </p>
        )}
      </Card>
    </div>
  );
}
