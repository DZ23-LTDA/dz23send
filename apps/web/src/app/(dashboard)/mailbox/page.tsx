"use client";

import { useState } from "react";
import { api } from "~/trpc/react";
import { Button } from "@usesend/ui/src/button";
import { Card } from "@usesend/ui/src/card";
import { Input } from "@usesend/ui/src/input";
import { H1 } from "@usesend/ui";

export default function MailboxPage() {
  const utils = api.useUtils();
  const { data: mailboxes } = api.mailbox.list.useQuery();
  const [selectedMailbox, setSelectedMailbox] = useState<string>();
  const mailboxId = selectedMailbox ?? mailboxes?.[0]?.id;
  const [search, setSearch] = useState("");
  const { data: messages, isLoading } = api.mailbox.messages.useQuery(
    { mailboxId: mailboxId!, folder: "INBOX", search: search || undefined },
    { enabled: Boolean(mailboxId) },
  );
  const createMailbox = api.mailbox.create.useMutation({ onSuccess: () => utils.mailbox.list.invalidate() });
  const createDraft = api.mailbox.createDraft.useMutation();
  const [newAddress, setNewAddress] = useState("");
  const [draftSubject, setDraftSubject] = useState("");
  const [draftText, setDraftText] = useState("");
  const [notice, setNotice] = useState<string>();

  return (
    <div className="space-y-5">
      <div><H1>Caixas de e-mail</H1><p className="text-sm text-muted-foreground">Caixa própria DZ23SEND — entrada, busca e rascunhos.</p></div>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Caixas">
        {mailboxes?.map((mailbox) => <Button key={mailbox.id} variant={mailbox.id === mailboxId ? "default" : "outline"} onClick={() => setSelectedMailbox(mailbox.id)}>{mailbox.displayName || mailbox.address}</Button>)}
      </div>
      <Card className="space-y-3 p-5"><h2 className="font-semibold">Criar caixa</h2><div className="flex flex-wrap gap-2"><Input aria-label="Endereço da caixa" type="email" placeholder="pessoa@dominio.com" value={newAddress} onChange={(event) => setNewAddress(event.target.value)} /><Button disabled={!newAddress || createMailbox.isPending} onClick={() => void createMailbox.mutateAsync({ address: newAddress })}>Criar</Button></div></Card>
      {mailboxId ? <Card className="space-y-3 p-5"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Entrada</h2><Input className="max-w-sm" aria-label="Buscar mensagens" placeholder="Buscar assunto, remetente ou texto" value={search} onChange={(event) => setSearch(event.target.value)} /></div>{isLoading ? <p>Carregando…</p> : messages?.data.length ? <div className="divide-y">{messages.data.map((message) => <article key={message.id} className="py-3"><div className="flex justify-between gap-3"><span className={message.isRead ? "" : "font-semibold"}>{message.subject || "(sem assunto)"}</span><time className="text-xs text-muted-foreground">{new Date(message.createdAt).toLocaleString("pt-BR")}</time></div><p className="text-sm text-muted-foreground">{message.from}</p><p className="truncate text-sm">{message.text || "Mensagem sem texto"}</p></article>)}</div> : <p className="text-sm text-muted-foreground">Nenhuma mensagem nesta caixa.</p>}</Card> : <Card className="p-5"><p className="text-sm text-muted-foreground">Crie uma caixa para começar.</p></Card>}
      {mailboxId ? <Card className="space-y-3 p-5"><h2 className="font-semibold">Novo rascunho</h2><Input aria-label="Assunto do rascunho" placeholder="Assunto" value={draftSubject} onChange={(event) => setDraftSubject(event.target.value)} /><textarea aria-label="Texto do rascunho" className="min-h-28 w-full rounded-md border bg-background p-3 text-sm" placeholder="Escreva uma mensagem…" value={draftText} onChange={(event) => setDraftText(event.target.value)} /><Button disabled={createDraft.isPending} onClick={async () => { await createDraft.mutateAsync({ mailboxId, to: [], subject: draftSubject, text: draftText }); setDraftSubject(""); setDraftText(""); setNotice("Rascunho salvo."); }}>Salvar rascunho</Button>{notice ? <p role="status" className="text-sm text-muted-foreground">{notice}</p> : null}</Card> : null}
    </div>
  );
}
