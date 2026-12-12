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
  const createDestination = api.aliases.createDestination.useMutation();
  const verifyDestination = api.aliases.verifyDestination.useMutation();
  const createAlias = api.aliases.create.useMutation({ onSuccess: () => utils.aliases.list.invalidate() });
  const [destinationEmail, setDestinationEmail] = useState("");
  const [verification, setVerification] = useState("");
  const [destinationId, setDestinationId] = useState<string>();
  const [aliasAddress, setAliasAddress] = useState("");
  const [message, setMessage] = useState<string>();

  async function addDestination() {
    const result = await createDestination.mutateAsync({ email: destinationEmail });
    setDestinationId(result.destination.id);
    setMessage(result.verificationToken
      ? `Destino criado. Token de teste local: ${result.verificationToken}`
      : "Destino criado. Verifique o e-mail enviado para concluir a confirmação.");
    setDestinationEmail("");
  }

  async function verify() {
    if (!destinationId) return;
    await verifyDestination.mutateAsync({ id: destinationId, token: verification });
    setMessage("Destino verificado. Agora ele pode receber um alias.");
    setVerification("");
  }

  async function addAlias() {
    if (!destinationId) return;
    await createAlias.mutateAsync({ address: aliasAddress, destinationIds: [destinationId] });
    setAliasAddress("");
    setMessage("Alias criado e associado ao destino verificado.");
  }

  return (
    <div className="space-y-6">
      <div><H1>Aliases de entrada</H1><p className="text-sm text-muted-foreground">Configure recebimento e encaminhamento por organização.</p></div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="space-y-3 p-5"><h2 className="font-semibold">1. Destino</h2><Input aria-label="E-mail de destino" type="email" placeholder="destino@exemplo.com" value={destinationEmail} onChange={(event) => setDestinationEmail(event.target.value)} /><Button disabled={!destinationEmail || createDestination.isPending} onClick={() => void addDestination()}>Adicionar destino</Button></Card>
        <Card className="space-y-3 p-5"><h2 className="font-semibold">2. Verificação</h2><Input aria-label="Token de verificação" placeholder="Token recebido" value={verification} onChange={(event) => setVerification(event.target.value)} /><Button disabled={!destinationId || !verification || verifyDestination.isPending} onClick={() => void verify()}>Verificar destino</Button></Card>
        <Card className="space-y-3 p-5"><h2 className="font-semibold">3. Alias</h2><Input aria-label="Endereço do alias" type="email" placeholder="suporte@seu-dominio.com" value={aliasAddress} onChange={(event) => setAliasAddress(event.target.value)} /><Button disabled={!destinationId || !aliasAddress || createAlias.isPending} onClick={() => void addAlias()}>Criar alias</Button></Card>
      </div>
      {message ? <p role="status" className="text-sm text-muted-foreground">{message}</p> : null}
      <Card className="p-5"><h2 className="mb-4 font-semibold">Aliases configurados</h2>{isLoading ? <p>Carregando…</p> : aliases?.length ? <div className="space-y-3">{aliases.map((alias) => <div key={alias.id} className="rounded border p-3"><div className="font-medium">{alias.address}</div><div className="text-sm text-muted-foreground">{alias.destinations.map(({ destination }) => destination.email).join(", ") || "Sem destino"}</div></div>)}</div> : <p className="text-sm text-muted-foreground">Nenhum alias configurado.</p>}</Card>
    </div>
  );
}
