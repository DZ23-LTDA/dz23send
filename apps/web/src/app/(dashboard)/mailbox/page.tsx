"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MutableRefObject,
} from "react";
import { api } from "~/trpc/react";
import { Button } from "@usesend/ui/src/button";
import { Card } from "@usesend/ui/src/card";
import { Input } from "@usesend/ui/src/input";
import { H1 } from "@usesend/ui";
import { useTeam } from "~/providers/team-context";

function formatMailboxBytes(bytes: bigint | null | undefined) {
  if (bytes == null) return "indisponível";
  const value = Number(bytes);
  if (!Number.isSafeInteger(value) || value < 0) return "indisponível";
  if (value < 1024) return `${value} B`;
  const units = ["KiB", "MiB", "GiB", "TiB"];
  let amount = value;
  let unit = -1;
  while (amount >= 1024 && unit < units.length - 1) {
    amount /= 1024;
    unit += 1;
  }
  return `${amount.toFixed(amount >= 10 ? 0 : 1)} ${units[unit]}`;
}

function mailboxQuotaPercent(
  usedBytes: bigint | null | undefined,
  quotaBytes: bigint | null | undefined,
) {
  if (usedBytes == null || quotaBytes == null || quotaBytes <= 0n) return null;
  const used = Number(usedBytes);
  const quota = Number(quotaBytes);
  if (!Number.isSafeInteger(used) || !Number.isSafeInteger(quota)) return null;
  return Math.min(100, Math.max(0, Math.round((used / quota) * 100)));
}

export default function MailboxPage() {
  const { currentIsAdmin } = useTeam();
  const folders = [
    ["INBOX", "Entrada"],
    ["SENT", "Enviados"],
    ["DRAFTS", "Rascunhos"],
    ["SPAM", "Spam"],
    ["TRASH", "Lixeira"],
    ["ARCHIVE", "Arquivo"],
  ] as const;
  const utils = api.useUtils();
  const {
    data: mailboxes,
    isLoading: mailboxesLoading,
    error: mailboxesError,
    refetch: refetchMailboxes,
  } = api.mailbox.list.useQuery();
  const { data: adminMailboxes } = api.mailbox.adminList.useQuery(undefined, {
    enabled: currentIsAdmin,
  });
  const [selectedMailbox, setSelectedMailbox] = useState<string>();
  const mailboxTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const mailboxId = selectedMailbox ?? mailboxes?.[0]?.id;
  const mailboxStore = mailboxes?.find(
    (mailbox) => mailbox.id === mailboxId,
  )?.store;
  const sieveAvailable = mailboxStore === "stalwart";
  const selectedMailboxDetails = mailboxes?.find(
    (mailbox) => mailbox.id === mailboxId,
  );
  const quotaPercent = mailboxQuotaPercent(
    selectedMailboxDetails?.usedBytes,
    selectedMailboxDetails?.quotaBytes,
  );
  const [imapHost, setImapHost] = useState("");
  const [imapPort, setImapPort] = useState("993");
  const [imapSecure, setImapSecure] = useState(true);
  const [imapUser, setImapUser] = useState("");
  const [imapPassword, setImapPassword] = useState("");
  const [imapFolder, setImapFolder] = useState("INBOX");
  const { data: imapImports } = api.mailbox.listImapImports.useQuery(
    { mailboxId: mailboxId! },
    { enabled: Boolean(mailboxId && currentIsAdmin) },
  );
  const importFromImap = api.mailbox.importFromImap.useMutation({
    onSuccess: async (result) => {
      await Promise.all([
        utils.mailbox.listImapImports.invalidate(),
        utils.mailbox.messages.invalidate(),
      ]);
      setImapPassword("");
      setNotice(
        `Importação concluída: ${result.importedCount} mensagem(ns) nova(s), ${result.skippedCount} duplicata(s).`,
      );
    },
    onError: (error) => setNotice(`Importação não concluída: ${error.message}`),
  });
  const rollbackImapImport = api.mailbox.rollbackImapImport.useMutation({
    onSuccess: async (result) => {
      await Promise.all([
        utils.mailbox.listImapImports.invalidate(),
        utils.mailbox.messages.invalidate(),
      ]);
      setNotice(
        `${result.deletedCount} mensagem(ns) removida(s) pelo rollback.`,
      );
    },
    onError: (error) => setNotice(`Rollback não concluído: ${error.message}`),
  });
  const { data: sieveScripts } = api.mailbox.sieveScripts.useQuery(
    { mailboxId: mailboxId! },
    { enabled: Boolean(mailboxId && sieveAvailable) },
  );
  const saveSieveFilter = api.mailbox.saveSieveFilter.useMutation({
    onSuccess: () => {
      void utils.mailbox.sieveScripts.invalidate();
      setNotice("Filtro Sieve salvo e ativado.");
    },
  });
  const [folder, setFolder] = useState<(typeof folders)[number][0]>("INBOX");
  const folderTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [search, setSearch] = useState("");
  const [fromFilter, setFromFilter] = useState("");
  const [dateFromFilter, setDateFromFilter] = useState("");
  const [dateToFilter, setDateToFilter] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [starredOnly, setStarredOnly] = useState(false);
  const [labelFilter, setLabelFilter] = useState<string>();
  const [selectedMessage, setSelectedMessage] = useState<string>();
  const [mobileReaderVisible, setMobileReaderVisible] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const draftDetailsRef = useRef<HTMLDetailsElement | null>(null);
  const draftToInputRef = useRef<HTMLInputElement | null>(null);
  const { data: labels } = api.mailbox.labels.useQuery(
    { mailboxId: mailboxId! },
    { enabled: Boolean(mailboxId) },
  );
  const createLabel = api.mailbox.createLabel.useMutation({
    onSuccess: () => void utils.mailbox.labels.invalidate(),
  });
  const setLabels = api.mailbox.setLabels.useMutation({
    onSuccess: () => void utils.mailbox.message.invalidate(),
  });
  const {
    data: messages,
    isLoading,
    error: messagesError,
  } = api.mailbox.messages.useQuery(
    {
      mailboxId: mailboxId!,
      folder,
      search: search || undefined,
      from: fromFilter || undefined,
      dateFrom: dateFromFilter
        ? new Date(`${dateFromFilter}T00:00:00`)
        : undefined,
      dateTo: dateToFilter
        ? new Date(`${dateToFilter}T23:59:59.999`)
        : undefined,
      isRead: unreadOnly ? false : undefined,
      isStarred: starredOnly ? true : undefined,
      labelId: labelFilter,
    },
    { enabled: Boolean(mailboxId) },
  );
  const createMailbox = api.mailbox.create.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.mailbox.list.invalidate(),
        utils.mailbox.adminList.invalidate(),
      ]);
      setNotice("Caixa criada.");
    },
  });
  const disableMailbox = api.mailbox.disable.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.mailbox.list.invalidate(),
        utils.mailbox.adminList.invalidate(),
      ]);
      setSelectedMailbox(undefined);
      setNotice("Caixa desativada e credencial revogada.");
    },
  });
  const restoreMailbox = api.mailbox.restore.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.mailbox.list.invalidate(),
        utils.mailbox.adminList.invalidate(),
      ]);
      setNotice("Caixa restaurada e acesso reativado.");
    },
  });
  const setMailboxQuota = api.mailbox.setQuota.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.mailbox.list.invalidate(),
        utils.mailbox.adminList.invalidate(),
      ]);
      setNotice("Quota atualizada.");
    },
  });
  const exportMailbox = api.mailbox.exportMessages.useMutation();
  const createDraft = api.mailbox.createDraft.useMutation();
  const updateDraft = api.mailbox.updateDraft.useMutation({
    onSuccess: () => {
      void utils.mailbox.messages.invalidate();
      void utils.mailbox.message.invalidate();
      setNotice("Rascunho atualizado.");
    },
  });
  const deleteDraft = api.mailbox.deleteDraft.useMutation({
    onSuccess: () => {
      void utils.mailbox.messages.invalidate();
      setSelectedMessage(undefined);
      setMobileReaderVisible(false);
      setNotice("Rascunho excluído.");
    },
  });
  const reply = api.mailbox.reply.useMutation({
    onSuccess: () => {
      void utils.mailbox.messages.invalidate();
      setReplyText("");
      setNotice("Resposta enviada.");
    },
  });
  const replyAll = api.mailbox.replyAll.useMutation({
    onSuccess: () => {
      void utils.mailbox.messages.invalidate();
      setReplyText("");
      setNotice("Resposta para todos enviada.");
    },
  });
  const forward = api.mailbox.forward.useMutation({
    onSuccess: () => {
      void utils.mailbox.messages.invalidate();
      setForwardTo("");
      setForwardNote("");
      setNotice("Mensagem encaminhada.");
    },
  });
  const createAttachmentUploadUrl =
    api.mailbox.createAttachmentUploadUrl.useMutation();
  const addDraftAttachment = api.mailbox.addDraftAttachment.useMutation({
    onSuccess: () => {
      void utils.mailbox.message.invalidate();
      setNotice("Anexo adicionado ao rascunho.");
    },
  });
  const attachmentDownloadUrl = api.mailbox.attachmentDownloadUrl.useMutation();
  const sendDraft = api.mailbox.sendDraft.useMutation({
    onSuccess: () => {
      void utils.mailbox.messages.invalidate();
      setSelectedMessage(undefined);
      setMobileReaderVisible(false);
      setNotice(
        "Envio enfileirado; a entrega será confirmada pelo status do e-mail.",
      );
    },
  });
  const updateMessage = api.mailbox.updateMessage.useMutation({
    onSuccess: () => {
      void utils.mailbox.messages.invalidate();
      void utils.mailbox.message.invalidate();
    },
  });
  const setLegalHold = api.mailbox.setLegalHold.useMutation({
    onSuccess: async () => {
      await Promise.all([
        utils.mailbox.messages.invalidate(),
        utils.mailbox.message.invalidate(),
      ]);
      setNotice("Retenção legal atualizada.");
    },
  });
  const { data: messageDetail } = api.mailbox.message.useQuery(
    { mailboxId: mailboxId!, messageId: selectedMessage! },
    { enabled: Boolean(mailboxId && selectedMessage) },
  );
  const { data: threadMessages } = api.mailbox.thread.useQuery(
    { mailboxId: mailboxId!, threadId: messageDetail?.threadId! },
    { enabled: Boolean(mailboxId && messageDetail?.threadId) },
  );
  const [newAddress, setNewAddress] = useState("");
  const [quotaDrafts, setQuotaDrafts] = useState<Record<string, string>>({});
  const [draftSubject, setDraftSubject] = useState("");
  const [draftTo, setDraftTo] = useState("");
  const [draftText, setDraftText] = useState("");
  const [newDraftAttachments, setNewDraftAttachments] = useState<File[]>([]);
  const [editDraftTo, setEditDraftTo] = useState("");
  const [editDraftSubject, setEditDraftSubject] = useState("");
  const [editDraftText, setEditDraftText] = useState("");
  const [replyText, setReplyText] = useState("");
  const [forwardTo, setForwardTo] = useState("");
  const [forwardNote, setForwardNote] = useState("");
  const [labelName, setLabelName] = useState("");
  const [selectedLabelIds, setSelectedLabelIds] = useState<string[]>([]);
  const [optimisticStarred, setOptimisticStarred] = useState<
    Record<string, boolean>
  >({});
  const [pendingStarMessageId, setPendingStarMessageId] = useState<string>();
  const [isOnline, setIsOnline] = useState(true);
  const [notice, setNotice] = useState<string>();
  const [sieveName, setSieveName] = useState("meu-filtro");
  const [sieveField, setSieveField] = useState<"subject" | "from">("subject");
  const [sieveOperator, setSieveOperator] = useState<"contains" | "is">(
    "contains",
  );
  const [sieveValue, setSieveValue] = useState("");
  const [sieveAction, setSieveAction] = useState<"archive" | "trash" | "keep">(
    "archive",
  );

  function parseRecipients(value: string) {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }

  async function toggleStar(message: { id: string; isStarred: boolean }) {
    if (!mailboxId || !isOnline || pendingStarMessageId) return;
    const previous = optimisticStarred[message.id] ?? message.isStarred;
    const next = !previous;
    setOptimisticStarred((current) => ({
      ...current,
      [message.id]: next,
    }));
    setPendingStarMessageId(message.id);
    try {
      await updateMessage.mutateAsync({
        mailboxId,
        messageId: message.id,
        isStarred: next,
      });
      setNotice(next ? "Mensagem favoritada." : "Favorito removido.");
    } catch (error) {
      setOptimisticStarred((current) => ({
        ...current,
        [message.id]: previous,
      }));
      setNotice(
        error instanceof Error
          ? `Não foi possível atualizar o favorito: ${error.message}`
          : "Não foi possível atualizar o favorito.",
      );
    } finally {
      setPendingStarMessageId(undefined);
    }
  }

  async function uploadDraftAttachment(file: File, draftId?: string) {
    const messageId = draftId ?? messageDetail?.id;
    if (
      !mailboxId ||
      !messageId ||
      (draftId === undefined && messageDetail?.folder !== "DRAFTS")
    )
      return false;
    try {
      const upload = await createAttachmentUploadUrl.mutateAsync({
        mailboxId,
        messageId,
        filename: file.name,
        mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size,
      });
      const response = await fetch(upload.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      if (!response.ok) throw new Error("Falha ao enviar anexo");
      await addDraftAttachment.mutateAsync({
        mailboxId,
        messageId,
        filename: file.name,
        mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size,
        storageKey: upload.storageKey,
      });
      return true;
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Falha ao adicionar anexo.",
      );
      return false;
    }
  }

  async function downloadAttachment(attachmentId: string) {
    if (!mailboxId || !messageDetail) return;
    const result = await attachmentDownloadUrl.mutateAsync({
      mailboxId,
      messageId: messageDetail.id,
      attachmentId,
    });
    window.open(result.downloadUrl, "_blank", "noopener,noreferrer");
  }

  async function downloadMailboxExport(format: "eml" | "mbox") {
    if (!mailboxId) return;
    const result = await exportMailbox.mutateAsync({ mailboxId, format });
    const blob = new Blob([result.content], {
      type: format === "eml" ? "message/rfc822" : "application/mbox",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = result.filename;
    anchor.click();
    URL.revokeObjectURL(url);
    setNotice(
      `${result.messageCount} mensagem(ns) exportada(s) em ${format.toUpperCase()}.`,
    );
  }

  useEffect(() => {
    if (messageDetail?.folder !== "DRAFTS") return;
    setEditDraftTo(messageDetail.to.join(", "));
    setEditDraftSubject(messageDetail.subject);
    setEditDraftText(messageDetail.text ?? "");
  }, [messageDetail]);

  useEffect(() => {
    setSelectedLabelIds(
      messageDetail?.labels.map(({ label }) => label.id) ?? [],
    );
  }, [messageDetail]);

  useEffect(() => {
    const updateOnlineState = () => setIsOnline(window.navigator.onLine);
    updateOnlineState();
    window.addEventListener("online", updateOnlineState);
    window.addEventListener("offline", updateOnlineState);
    return () => {
      window.removeEventListener("online", updateOnlineState);
      window.removeEventListener("offline", updateOnlineState);
    };
  }, []);

  useEffect(() => {
    function handleKeyboardShortcut(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSelectedMessage(undefined);
        setMobileReaderVisible(false);
        return;
      }

      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
      ) {
        return;
      }

      if (!mailboxId) return;
      if (event.key === "/") {
        event.preventDefault();
        searchInputRef.current?.focus();
      } else if (event.key.toLowerCase() === "c") {
        event.preventDefault();
        draftDetailsRef.current?.setAttribute("open", "");
        draftToInputRef.current?.focus();
      } else if (
        event.key.toLowerCase() === "j" ||
        event.key.toLowerCase() === "k"
      ) {
        const messageIds = messages?.data.map((message) => message.id) ?? [];
        if (!messageIds.length) return;

        event.preventDefault();
        const currentIndex = selectedMessage
          ? messageIds.indexOf(selectedMessage)
          : -1;
        const direction = event.key.toLowerCase() === "j" ? 1 : -1;
        const nextIndex =
          currentIndex === -1
            ? direction === 1
              ? 0
              : messageIds.length - 1
            : Math.min(
                messageIds.length - 1,
                Math.max(0, currentIndex + direction),
              );
        const nextMessageId = messageIds[nextIndex];
        setSelectedMessage(nextMessageId);
        setMobileReaderVisible(true);
        requestAnimationFrame(() => {
          document
            .querySelector<HTMLButtonElement>(
              `[data-mailbox-message-id="${nextMessageId}"]`,
            )
            ?.focus();
        });
      }
    }

    window.addEventListener("keydown", handleKeyboardShortcut);
    return () => window.removeEventListener("keydown", handleKeyboardShortcut);
  }, [mailboxId, messages?.data, selectedMessage]);

  const moveTabFocus = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    values: readonly string[],
    currentValue: string | undefined,
    setValue: (value: string) => void,
    refs: MutableRefObject<Record<string, HTMLButtonElement | null>>,
  ) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
      return;
    }
    event.preventDefault();
    const currentIndex = Math.max(0, values.indexOf(currentValue ?? ""));
    const direction = event.key === "ArrowLeft" ? -1 : 1;
    const nextIndex =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? values.length - 1
          : (currentIndex + direction + values.length) % values.length;
    const nextValue = values[nextIndex];
    if (!nextValue) return;
    setValue(nextValue);
    refs.current[nextValue]?.focus();
  };

  const folderValues = folders.map(([value]) => value);

  return (
    <div className="space-y-5">
      <div
        aria-live="polite"
        role="status"
        className="min-h-5 text-sm text-muted-foreground"
      >
        {notice ?? ""}
      </div>
      {!isOnline ? (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
        >
          Sem conexão com a internet. Alterações de mensagens estão bloqueadas e
          o texto digitado permanece nesta tela para tentar novamente quando a
          conexão voltar.
        </div>
      ) : null}
      <details className="rounded-lg border bg-card">
        <summary className="cursor-pointer px-5 py-4 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Configurações da caixa
        </summary>
        <Card className="space-y-3 border-0 border-t p-5 shadow-none">
          <div>
            <h2 className="text-lg font-semibold">Filtros da caixa</h2>
            <p className="text-sm text-muted-foreground">
              Escolha uma regra segura; o backend DZ23 compila e ativa o Sieve
              sem expor credenciais ao navegador.
            </p>
          </div>
          {!sieveAvailable ? (
            <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
              Filtros Sieve ficam disponíveis quando esta caixa está conectada
              ao store Stalwart.
            </p>
          ) : null}
          {sieveAvailable ? (
            <>
              <div className="grid gap-3 md:grid-cols-[minmax(0,180px)_minmax(0,150px)_1fr_minmax(0,150px)]">
                <Input
                  value={sieveName}
                  onChange={(event) => setSieveName(event.target.value)}
                  aria-label="Nome do filtro"
                />
                <select
                  className="h-10 rounded-md border bg-background px-3 text-sm"
                  value={sieveField}
                  onChange={(event) =>
                    setSieveField(event.target.value as "subject" | "from")
                  }
                  aria-label="Campo do filtro"
                >
                  <option value="subject">Assunto</option>
                  <option value="from">Remetente</option>
                </select>
                <div className="flex gap-2">
                  <select
                    className="h-10 rounded-md border bg-background px-3 text-sm"
                    value={sieveOperator}
                    onChange={(event) =>
                      setSieveOperator(event.target.value as "contains" | "is")
                    }
                    aria-label="Operador do filtro"
                  >
                    <option value="contains">contém</option>
                    <option value="is">é igual a</option>
                  </select>
                  <Input
                    value={sieveValue}
                    onChange={(event) => setSieveValue(event.target.value)}
                    placeholder="valor"
                    aria-label="Valor do filtro"
                  />
                </div>
                <select
                  className="h-10 rounded-md border bg-background px-3 text-sm"
                  value={sieveAction}
                  onChange={(event) =>
                    setSieveAction(
                      event.target.value as "archive" | "trash" | "keep",
                    )
                  }
                  aria-label="Ação do filtro"
                >
                  <option value="archive">mover para arquivo</option>
                  <option value="trash">mover para lixeira</option>
                  <option value="keep">manter na entrada</option>
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  disabled={
                    !isOnline ||
                    !mailboxId ||
                    !sieveValue.trim() ||
                    saveSieveFilter.isPending
                  }
                  onClick={() => {
                    if (mailboxId) {
                      void saveSieveFilter.mutateAsync({
                        mailboxId,
                        name: sieveName,
                        field: sieveField,
                        operator: sieveOperator,
                        value: sieveValue,
                        action: sieveAction,
                      });
                    }
                  }}
                >
                  {saveSieveFilter.isPending
                    ? "Salvando…"
                    : "Salvar e ativar filtro"}
                </Button>
                <span className="text-sm text-muted-foreground">
                  {sieveScripts?.length ?? 0} filtro(s) no store
                </span>
              </div>
            </>
          ) : null}
        </Card>
      </details>
      <div className="min-h-[21rem] md:min-h-[12rem]">
        {mailboxId ? (
          <Card className="flex flex-wrap items-center gap-2 p-3">
            <span className="text-sm font-medium">Filtros:</span>
            <Button
              size="sm"
              variant={unreadOnly ? "default" : "outline"}
              onClick={() => setUnreadOnly((value) => !value)}
            >
              Não lidas
            </Button>
            <Button
              size="sm"
              variant={starredOnly ? "default" : "outline"}
              onClick={() => setStarredOnly((value) => !value)}
            >
              Favoritas
            </Button>
            <select
              aria-label="Filtrar por etiqueta"
              className="h-9 rounded-md border bg-background px-2 text-sm"
              value={labelFilter ?? ""}
              onChange={(event) =>
                setLabelFilter(event.target.value || undefined)
              }
            >
              <option value="">Todas as etiquetas</option>
              {labels?.map((label) => (
                <option key={label.id} value={label.id}>
                  {label.name}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setUnreadOnly(false);
                setStarredOnly(false);
                setLabelFilter(undefined);
              }}
            >
              Limpar
            </Button>
          </Card>
        ) : null}
        {mailboxId ? (
          <Card className="space-y-3 p-5">
            <h2 className="font-semibold">Etiquetas</h2>
            <div className="flex flex-wrap gap-2">
              {labels?.map((label) => (
                <Button
                  key={label.id}
                  size="sm"
                  variant={
                    selectedLabelIds.includes(label.id) ? "default" : "outline"
                  }
                  disabled={
                    !isOnline || !selectedMessage || setLabels.isPending
                  }
                  onClick={() => {
                    if (!selectedMessage) return;
                    const next = selectedLabelIds.includes(label.id)
                      ? selectedLabelIds.filter((id) => id !== label.id)
                      : [...selectedLabelIds, label.id];
                    setSelectedLabelIds(next);
                    void setLabels.mutateAsync({
                      mailboxId,
                      messageId: selectedMessage,
                      labelIds: next,
                    });
                  }}
                >
                  {label.name}
                </Button>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                aria-label="Nome da etiqueta"
                placeholder="Trabalho"
                value={labelName}
                onChange={(event) => setLabelName(event.target.value)}
              />
              <Button
                disabled={
                  !isOnline || !labelName.trim() || createLabel.isPending
                }
                onClick={async () => {
                  await createLabel.mutateAsync({
                    mailboxId,
                    name: labelName.trim(),
                  });
                  setLabelName("");
                }}
              >
                Criar etiqueta
              </Button>
            </div>
          </Card>
        ) : null}
      </div>
      <div>
        <H1>Caixas de e-mail</H1>
        <p className="text-sm text-muted-foreground">
          Caixa própria DZ23SEND — entrada, busca e rascunhos.
        </p>
      </div>
      {mailboxesLoading ? (
        <p
          role="status"
          aria-busy="true"
          className="text-sm text-muted-foreground"
        >
          Carregando suas caixas…
        </p>
      ) : null}
      {mailboxesError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-4"
        >
          <p className="text-sm text-destructive">
            Não foi possível carregar suas caixas. Tente novamente.
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void refetchMailboxes()}
          >
            Tentar novamente
          </Button>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Caixas">
        {mailboxes?.map((mailbox) => (
          <Button
            key={mailbox.id}
            role="tab"
            id={`mailbox-tab-${mailbox.id}`}
            aria-controls="mailbox-panel"
            aria-selected={mailbox.id === mailboxId}
            tabIndex={mailbox.id === mailboxId ? 0 : -1}
            ref={(element) => {
              mailboxTabRefs.current[mailbox.id] = element;
            }}
            onKeyDown={(event) =>
              moveTabFocus(
                event,
                mailboxes?.map(({ id }) => id) ?? [],
                mailboxId,
                setSelectedMailbox,
                mailboxTabRefs,
              )
            }
            variant={mailbox.id === mailboxId ? "default" : "outline"}
            onClick={() => {
              setSelectedMailbox(mailbox.id);
              setSelectedMessage(undefined);
              setMobileReaderVisible(false);
            }}
          >
            {mailbox.displayName || mailbox.address}
          </Button>
        ))}
      </div>
      {selectedMailboxDetails ? (
        <Card
          id="mailbox-panel"
          role="tabpanel"
          tabIndex={0}
          aria-labelledby={mailboxId ? `mailbox-tab-${mailboxId}` : undefined}
          className="space-y-3 p-5"
          aria-label="Uso da caixa"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-semibold">Uso da caixa</h2>
              <p className="text-sm text-muted-foreground">
                Consumo persistido na quota canônica desta caixa.
              </p>
            </div>
            {selectedMailboxDetails.quotaAvailable ? (
              <p className="text-sm font-medium">
                {formatMailboxBytes(selectedMailboxDetails.usedBytes)} /{" "}
                {formatMailboxBytes(selectedMailboxDetails.quotaBytes)}
              </p>
            ) : null}
          </div>
          {selectedMailboxDetails.quotaAvailable && quotaPercent != null ? (
            <div
              role="progressbar"
              aria-label="Percentual de quota utilizado"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={quotaPercent}
              className="h-2 overflow-hidden rounded-full bg-muted"
            >
              <div
                className={`h-full transition-[width] ${
                  quotaPercent >= 90
                    ? "bg-destructive"
                    : quotaPercent >= 75
                      ? "bg-amber-500"
                      : "bg-primary"
                }`}
                style={{ width: `${quotaPercent}%` }}
              />
            </div>
          ) : null}
          {!selectedMailboxDetails.quotaAvailable ? (
            <p role="alert" className="text-sm text-destructive">
              A quota desta caixa ainda não está disponível. O sistema não
              exibirá um limite fictício; sincronize ou reprovisione a caixa
              antes de confiar neste indicador.
            </p>
          ) : quotaPercent != null && quotaPercent >= 90 ? (
            <p role="status" className="text-sm text-destructive">
              Quota quase esgotada. Novas mensagens poderão ser recusadas pelo
              backend quando o limite for atingido.
            </p>
          ) : null}
        </Card>
      ) : null}
      <Card className="space-y-3 p-5">
        <h2 className="font-semibold">Criar caixa</h2>
        <div className="flex flex-wrap gap-2">
          <Input
            aria-label="Endereço da caixa"
            type="email"
            placeholder="pessoa@dominio.com"
            value={newAddress}
            onChange={(event) => setNewAddress(event.target.value)}
          />
          <Button
            disabled={!isOnline || !newAddress || createMailbox.isPending}
            onClick={() =>
              void createMailbox.mutateAsync({ address: newAddress })
            }
          >
            Criar
          </Button>
          {mailboxId ? (
            <>
              <Button
                variant="outline"
                disabled={!isOnline || exportMailbox.isPending}
                onClick={() => void downloadMailboxExport("eml")}
              >
                Exportar EML
              </Button>
              <Button
                variant="outline"
                disabled={!isOnline || exportMailbox.isPending}
                onClick={() => void downloadMailboxExport("mbox")}
              >
                Exportar MBOX
              </Button>
              <Button
                variant="destructive"
                disabled={!isOnline || disableMailbox.isPending}
                onClick={() => {
                  if (
                    window.confirm("Desativar esta caixa e revogar seu acesso?")
                  ) {
                    void disableMailbox.mutateAsync({ mailboxId });
                  }
                }}
              >
                Desativar caixa
              </Button>
            </>
          ) : null}
        </div>
      </Card>
      {currentIsAdmin ? (
        <details className="rounded-lg border bg-card">
          <summary className="cursor-pointer px-5 py-4 font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Administração de caixas
          </summary>
          <Card
            className="space-y-4 border-0 border-t p-5 shadow-none"
            aria-label="Administração de caixas"
          >
            <div>
              <h2 className="font-semibold">Administração de caixas</h2>
              <p className="text-sm text-muted-foreground">
                Gerencie quota e ciclo de vida sem acessar mensagens ou
                credenciais. Caixas suspensas permanecem visíveis para
                restauração tenant-scoped.
              </p>
            </div>
            {adminMailboxes?.length ? (
              <div className="space-y-3">
                {adminMailboxes.map((mailbox) => {
                  const quotaDraft =
                    quotaDrafts[mailbox.id] ??
                    mailbox.quotaBytes?.toString() ??
                    "";
                  return (
                    <div
                      key={mailbox.id}
                      className="flex flex-col gap-3 rounded-md border p-3 md:flex-row md:items-center md:justify-between"
                    >
                      <div>
                        <p className="font-medium">
                          {mailbox.displayName || mailbox.address}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {mailbox.enabled ? "Ativa" : "Suspensa"} · uso{" "}
                          {formatMailboxBytes(mailbox.usedBytes)}
                          {mailbox.quotaAvailable
                            ? ` / ${formatMailboxBytes(mailbox.quotaBytes)}`
                            : " · quota indisponível"}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          aria-label={`Quota de ${mailbox.address} em bytes`}
                          inputMode="numeric"
                          value={quotaDraft}
                          onChange={(event) =>
                            setQuotaDrafts((current) => ({
                              ...current,
                              [mailbox.id]: event.target.value,
                            }))
                          }
                          className="w-40"
                        />
                        <Button
                          variant="outline"
                          disabled={
                            !quotaDraft ||
                            setMailboxQuota.isPending ||
                            !/^\d+$/.test(quotaDraft)
                          }
                          onClick={() =>
                            void setMailboxQuota.mutateAsync({
                              mailboxId: mailbox.id,
                              quotaBytes: quotaDraft,
                            })
                          }
                        >
                          Salvar quota
                        </Button>
                        {!mailbox.enabled ? (
                          <Button
                            disabled={restoreMailbox.isPending}
                            onClick={() =>
                              void restoreMailbox.mutateAsync({
                                mailboxId: mailbox.id,
                              })
                            }
                          >
                            Restaurar
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Nenhuma caixa cadastrada neste tenant.
              </p>
            )}
          </Card>
        </details>
      ) : null}
      {mailboxId && currentIsAdmin ? (
        <details className="rounded-lg border border-dashed bg-card">
          <summary className="cursor-pointer px-5 py-4 font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Migrar de uma caixa IMAP
          </summary>
          <Card className="space-y-4 border-0 border-t p-5 shadow-none">
            <div>
              <h2 className="font-semibold">Migrar de uma caixa IMAP</h2>
              <p className="text-sm text-muted-foreground">
                A senha é usada somente durante a conexão e não é armazenada. O
                host precisa resolver para um endereço público autorizado.
              </p>
            </div>
            <div className="grid gap-3 md:grid-cols-[2fr_1fr_1fr]">
              <Input
                aria-label="Host IMAP de origem"
                placeholder="imap.exemplo.com"
                value={imapHost}
                onChange={(event) => setImapHost(event.target.value)}
              />
              <Input
                aria-label="Porta IMAP de origem"
                type="number"
                min={1}
                max={65535}
                value={imapPort}
                onChange={(event) => setImapPort(event.target.value)}
              />
              <Input
                aria-label="Pasta IMAP de origem"
                placeholder="INBOX"
                value={imapFolder}
                onChange={(event) => setImapFolder(event.target.value)}
              />
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <Input
                aria-label="Usuário IMAP de origem"
                autoComplete="username"
                placeholder="conta@provedor.com"
                value={imapUser}
                onChange={(event) => setImapUser(event.target.value)}
              />
              <Input
                aria-label="Senha IMAP de origem"
                type="password"
                autoComplete="current-password"
                placeholder="Senha da conta de origem"
                value={imapPassword}
                onChange={(event) => setImapPassword(event.target.value)}
              />
            </div>
            <label
              className="flex items-center gap-2 text-sm"
              htmlFor="imap-secure"
            >
              <input
                id="imap-secure"
                type="checkbox"
                checked={imapSecure}
                onChange={(event) => setImapSecure(event.target.checked)}
              />
              Usar TLS direto (porta 993)
            </label>
            <Button
              disabled={
                !isOnline ||
                importFromImap.isPending ||
                !imapHost.trim() ||
                !imapUser.trim() ||
                !imapPassword ||
                !imapFolder.trim()
              }
              onClick={() => {
                void importFromImap.mutateAsync({
                  mailboxId,
                  host: imapHost,
                  port: Number(imapPort),
                  secure: imapSecure,
                  user: imapUser,
                  password: imapPassword,
                  folder: imapFolder,
                });
              }}
            >
              {importFromImap.isPending ? "Importando…" : "Iniciar importação"}
            </Button>
            <div className="space-y-2" aria-live="polite">
              <h3 className="text-sm font-medium">Últimos lotes</h3>
              {!imapImports?.length ? (
                <p className="text-sm text-muted-foreground">
                  Nenhuma importação registrada.
                </p>
              ) : (
                imapImports.map((run) => (
                  <div
                    key={run.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
                  >
                    <span>
                      {run.sourceFolder} · {run.status} · {run.importedCount}{" "}
                      nova(s)
                      {run.skippedCount
                        ? ` · ${run.skippedCount} duplicata(s)`
                        : ""}
                    </span>
                    {run.status !== "ROLLED_BACK" && run.importedCount > 0 ? (
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={!isOnline || rollbackImapImport.isPending}
                        onClick={() => {
                          if (
                            window.confirm(
                              "Remover as mensagens importadas por este lote? Essa ação não pode ser desfeita.",
                            )
                          ) {
                            void rollbackImapImport.mutateAsync({
                              mailboxId,
                              runId: run.id,
                            });
                          }
                        }}
                      >
                        Fazer rollback
                      </Button>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </Card>
        </details>
      ) : null}
      <div
        className="mailbox-workspace"
        data-mobile-view={
          mobileReaderVisible && messageDetail ? "reader" : "list"
        }
      >
        {mailboxId ? (
          <div className="contents">
            <aside
              className="mailbox-folder-nav"
              aria-label="Navegação da caixa"
            >
              <Card className="space-y-3 p-3">
                <div
                  className="flex flex-wrap gap-2"
                  role="tablist"
                  aria-label="Pastas"
                >
                  <span className="sr-only">Pasta</span>
                  {folders.map(([value, label]) => (
                    <Button
                      key={value}
                      role="tab"
                      id={`folder-tab-${value}`}
                      aria-controls="folder-panel"
                      aria-selected={folder === value}
                      tabIndex={folder === value ? 0 : -1}
                      ref={(element) => {
                        folderTabRefs.current[value] = element;
                      }}
                      onKeyDown={(event) =>
                        moveTabFocus(
                          event,
                          folderValues,
                          folder,
                          (nextFolder) => {
                            setFolder(
                              nextFolder as (typeof folders)[number][0],
                            );
                            setSelectedMessage(undefined);
                            setMobileReaderVisible(false);
                          },
                          folderTabRefs,
                        )
                      }
                      size="sm"
                      variant={folder === value ? "default" : "outline"}
                      onClick={() => {
                        setFolder(value);
                        setSelectedMessage(undefined);
                        setMobileReaderVisible(false);
                      }}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </Card>
            </aside>
            <Card className="mailbox-list-panel space-y-3 p-5">
              <div
                id="folder-panel"
                role="tabpanel"
                tabIndex={0}
                aria-labelledby={`folder-tab-${folder}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold">
                    {folders.find(([value]) => value === folder)?.[1]}
                  </h2>
                  <Input
                    ref={searchInputRef}
                    className="max-w-sm"
                    aria-label="Buscar mensagens"
                    aria-keyshortcuts="/"
                    title="Atalho: /"
                    placeholder="Buscar assunto, remetente ou texto"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </div>
                <div
                  className="grid gap-2 sm:grid-cols-3"
                  aria-label="Filtros avançados de mensagens"
                >
                  <Input
                    aria-label="Filtrar por remetente"
                    placeholder="Remetente"
                    type="email"
                    value={fromFilter}
                    onChange={(event) => setFromFilter(event.target.value)}
                  />
                  <Input
                    aria-label="Filtrar a partir de uma data"
                    type="date"
                    value={dateFromFilter}
                    onChange={(event) => setDateFromFilter(event.target.value)}
                  />
                  <Input
                    aria-label="Filtrar até uma data"
                    type="date"
                    value={dateToFilter}
                    onChange={(event) => setDateToFilter(event.target.value)}
                  />
                </div>
                {isLoading ? (
                  <p role="status" aria-busy="true">
                    Carregando mensagens…
                  </p>
                ) : messagesError ? (
                  <p role="alert" className="text-sm text-destructive">
                    Não foi possível carregar esta pasta. Tente novamente.
                  </p>
                ) : messages?.data.length ? (
                  <div className="divide-y">
                    {messages.data.map((message) => (
                      <article key={message.id} className="py-3">
                        <div className="flex items-start gap-2">
                          <button
                            type="button"
                            data-mailbox-message-id={message.id}
                            className={`min-w-0 flex-1 cursor-pointer rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                              selectedMessage === message.id
                                ? "bg-muted/60"
                                : ""
                            }`}
                            aria-label={`Abrir mensagem ${message.subject || "sem assunto"} de ${message.from}`}
                            aria-keyshortcuts="j k"
                            title="Atalhos: j próxima mensagem · k mensagem anterior"
                            aria-current={
                              selectedMessage === message.id
                                ? "true"
                                : undefined
                            }
                            onClick={() => {
                              setSelectedMessage(message.id);
                              setMobileReaderVisible(true);
                              if (
                                isOnline &&
                                !message.isRead &&
                                message.folder !== "DRAFTS"
                              )
                                void updateMessage.mutateAsync({
                                  mailboxId,
                                  messageId: message.id,
                                  isRead: true,
                                });
                            }}
                          >
                            <div className="flex justify-between gap-3">
                              <span
                                className={
                                  message.isRead ? "" : "font-semibold"
                                }
                              >
                                {message.subject || "(sem assunto)"}
                              </span>
                              <time className="text-xs text-muted-foreground">
                                {new Date(message.createdAt).toLocaleString(
                                  "pt-BR",
                                )}
                              </time>
                            </div>
                            <p className="text-sm text-muted-foreground">
                              {message.from}
                            </p>
                            <p className="truncate text-sm">
                              {message.text || "Mensagem sem texto"}
                            </p>
                          </button>
                          <Button
                            aria-label={
                              (optimisticStarred[message.id] ??
                              message.isStarred)
                                ? "Remover favorito"
                                : "Marcar favorito"
                            }
                            aria-pressed={
                              optimisticStarred[message.id] ?? message.isStarred
                            }
                            size="sm"
                            variant="ghost"
                            disabled={
                              !isOnline || pendingStarMessageId === message.id
                            }
                            onClick={(event) => {
                              event.stopPropagation();
                              void toggleStar(message);
                            }}
                          >
                            {(optimisticStarred[message.id] ??
                            message.isStarred)
                              ? "★"
                              : "☆"}
                          </Button>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Nenhuma mensagem nesta pasta.
                  </p>
                )}
              </div>
            </Card>
          </div>
        ) : (
          <Card className="p-5">
            <p className="text-sm text-muted-foreground">
              Crie uma caixa para começar.
            </p>
          </Card>
        )}
        {messageDetail ? (
          <Card className="mailbox-reader-panel space-y-3 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold">
                  {messageDetail.subject || "(sem assunto)"}
                </h2>
                <p className="text-sm text-muted-foreground">
                  Conversa · {threadMessages?.length ?? 1} mensagem(ns)
                </p>
              </div>
              <div className="flex max-w-full min-w-0 flex-wrap gap-2 md:justify-end">
                {messageDetail.folder !== "DRAFTS" ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!isOnline || updateMessage.isPending}
                      onClick={() =>
                        void updateMessage.mutateAsync({
                          mailboxId: mailboxId!,
                          messageId: messageDetail.id,
                          isRead: !messageDetail.isRead,
                        })
                      }
                    >
                      {messageDetail.isRead ? "Marcar não lida" : "Marcar lida"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!isOnline || updateMessage.isPending}
                      onClick={() =>
                        void updateMessage.mutateAsync({
                          mailboxId: mailboxId!,
                          messageId: messageDetail.id,
                          folder: "ARCHIVE",
                        })
                      }
                    >
                      Arquivar
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!isOnline || updateMessage.isPending}
                      onClick={() =>
                        void updateMessage.mutateAsync({
                          mailboxId: mailboxId!,
                          messageId: messageDetail.id,
                          folder: "TRASH",
                        })
                      }
                    >
                      Lixeira
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!isOnline || updateMessage.isPending}
                      onClick={() =>
                        void updateMessage.mutateAsync({
                          mailboxId: mailboxId!,
                          messageId: messageDetail.id,
                          folder: "SPAM",
                        })
                      }
                    >
                      Spam
                    </Button>
                  </>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!isOnline || updateMessage.isPending}
                    onClick={() =>
                      void updateMessage.mutateAsync({
                        mailboxId: mailboxId!,
                        messageId: messageDetail.id,
                        folder: "INBOX",
                      })
                    }
                  >
                    Restaurar na entrada
                  </Button>
                )}
                {currentIsAdmin ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!isOnline || setLegalHold.isPending}
                    onClick={() =>
                      void setLegalHold.mutateAsync({
                        mailboxId: mailboxId!,
                        messageId: messageDetail.id,
                        legalHold: !messageDetail.legalHold,
                      })
                    }
                  >
                    {messageDetail.legalHold
                      ? "Remover retenção legal"
                      : "Reter legalmente"}
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setSelectedMessage(undefined);
                    setMobileReaderVisible(false);
                  }}
                >
                  <span className="sm:hidden">Voltar para mensagens</span>
                  <span className="hidden sm:inline">Fechar</span>
                </Button>
              </div>
            </div>
            {messageDetail.folder === "DRAFTS" ? (
              <>
                <Input
                  aria-label="Destinatários do rascunho"
                  placeholder="destinatario@exemplo.com"
                  value={editDraftTo}
                  onChange={(event) => setEditDraftTo(event.target.value)}
                />
                <Input
                  aria-label="Assunto do rascunho"
                  placeholder="Assunto"
                  value={editDraftSubject}
                  onChange={(event) => setEditDraftSubject(event.target.value)}
                />
                <textarea
                  aria-label="Texto do rascunho"
                  className="min-h-28 w-full rounded-md border bg-background p-3 text-sm"
                  value={editDraftText}
                  onChange={(event) => setEditDraftText(event.target.value)}
                />
                <Input
                  aria-label="Adicionar anexo"
                  type="file"
                  disabled={!isOnline || createAttachmentUploadUrl.isPending}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void uploadDraftAttachment(file);
                    event.currentTarget.value = "";
                  }}
                />
                {messageDetail.attachments.length ? (
                  <div className="space-y-2 border-t pt-3">
                    <h3 className="font-medium">Anexos do rascunho</h3>
                    <div className="flex flex-wrap gap-2">
                      {messageDetail.attachments.map((attachment) => (
                        <Button
                          key={attachment.id}
                          size="sm"
                          variant="outline"
                          onClick={() => void downloadAttachment(attachment.id)}
                        >
                          {attachment.filename} · {attachment.sizeBytes} bytes
                        </Button>
                      ))}
                    </div>
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={!isOnline || updateDraft.isPending}
                    onClick={() =>
                      void updateDraft.mutateAsync({
                        mailboxId: mailboxId!,
                        messageId: messageDetail.id,
                        to: editDraftTo
                          .split(",")
                          .map((value) => value.trim())
                          .filter(Boolean),
                        subject: editDraftSubject,
                        text: editDraftText,
                      })
                    }
                  >
                    Atualizar rascunho
                  </Button>
                  <Button
                    disabled={!isOnline || sendDraft.isPending}
                    onClick={() =>
                      void sendDraft.mutateAsync({
                        mailboxId: mailboxId!,
                        messageId: messageDetail.id,
                      })
                    }
                  >
                    Enviar rascunho
                  </Button>
                  <Button
                    disabled={!isOnline || deleteDraft.isPending}
                    variant="outline"
                    onClick={() =>
                      void deleteDraft.mutateAsync({
                        mailboxId: mailboxId!,
                        messageId: messageDetail.id,
                      })
                    }
                  >
                    Excluir rascunho
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-3">
                  {threadMessages?.map((threadMessage) => (
                    <article
                      key={threadMessage.id}
                      className="rounded-md border p-3"
                    >
                      <div className="flex justify-between gap-3 text-sm">
                        <span className="font-medium">
                          {threadMessage.from}
                        </span>
                        <time className="text-xs text-muted-foreground">
                          {new Date(threadMessage.createdAt).toLocaleString(
                            "pt-BR",
                          )}
                        </time>
                      </div>
                      <p className="whitespace-pre-wrap pt-2 text-sm">
                        {threadMessage.text || "Mensagem sem texto"}
                      </p>
                    </article>
                  ))}
                </div>
                {messageDetail.attachments.length ? (
                  <div className="space-y-2 border-t pt-3">
                    <h3 className="font-medium">Anexos</h3>
                    {messageDetail.attachments.map((attachment) => (
                      <Button
                        key={attachment.id}
                        size="sm"
                        variant="outline"
                        onClick={() => void downloadAttachment(attachment.id)}
                      >
                        {attachment.filename} · {attachment.sizeBytes} bytes
                      </Button>
                    ))}
                  </div>
                ) : null}
                <div className="space-y-2 border-t pt-3">
                  <h3 className="font-medium">Responder</h3>
                  <textarea
                    aria-label="Texto da resposta"
                    className="min-h-24 w-full rounded-md border bg-background p-3 text-sm"
                    placeholder="Escreva sua resposta…"
                    value={replyText}
                    onChange={(event) => setReplyText(event.target.value)}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      disabled={
                        !isOnline || !replyText.trim() || reply.isPending
                      }
                      onClick={() =>
                        void reply.mutateAsync({
                          mailboxId: mailboxId!,
                          messageId: messageDetail.id,
                          text: replyText,
                        })
                      }
                    >
                      Enviar resposta
                    </Button>
                    <Button
                      variant="outline"
                      disabled={
                        !isOnline || !replyText.trim() || replyAll.isPending
                      }
                      onClick={() =>
                        void replyAll.mutateAsync({
                          mailboxId: mailboxId!,
                          messageId: messageDetail.id,
                          text: replyText,
                        })
                      }
                    >
                      Responder a todos
                    </Button>
                  </div>
                </div>
                <div className="space-y-2 border-t pt-3">
                  <h3 className="font-medium">Encaminhar</h3>
                  <Input
                    aria-label="Destinatários do encaminhamento"
                    placeholder="destinatario@exemplo.com, outro@exemplo.com"
                    value={forwardTo}
                    onChange={(event) => setForwardTo(event.target.value)}
                  />
                  <textarea
                    aria-label="Nota do encaminhamento"
                    className="min-h-20 w-full rounded-md border bg-background p-3 text-sm"
                    placeholder="Mensagem opcional"
                    value={forwardNote}
                    onChange={(event) => setForwardNote(event.target.value)}
                  />
                  <Button
                    variant="outline"
                    disabled={
                      !isOnline || !forwardTo.trim() || forward.isPending
                    }
                    onClick={() =>
                      void forward.mutateAsync({
                        mailboxId: mailboxId!,
                        messageId: messageDetail.id,
                        to: forwardTo
                          .split(",")
                          .map((value) => value.trim())
                          .filter(Boolean),
                        note: forwardNote,
                      })
                    }
                  >
                    Encaminhar
                  </Button>
                </div>
              </>
            )}
          </Card>
        ) : null}
      </div>
      {mailboxId ? (
        <details ref={draftDetailsRef} className="rounded-lg border bg-card">
          <summary className="cursor-pointer px-5 py-4 font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Novo rascunho
          </summary>
          <Card className="space-y-3 border-0 border-t p-5 shadow-none">
            <Input
              ref={draftToInputRef}
              aria-label="Destinatários do novo rascunho"
              aria-keyshortcuts="c"
              title="Atalho: c"
              placeholder="Para: pessoa@exemplo.com, outra@exemplo.com"
              value={draftTo}
              onChange={(event) => setDraftTo(event.target.value)}
            />
            <Input
              aria-label="Assunto do rascunho"
              placeholder="Assunto"
              value={draftSubject}
              onChange={(event) => setDraftSubject(event.target.value)}
            />
            <textarea
              aria-label="Texto do rascunho"
              className="min-h-28 w-full rounded-md border bg-background p-3 text-sm"
              placeholder="Escreva uma mensagem…"
              value={draftText}
              onChange={(event) => setDraftText(event.target.value)}
            />
            <Input
              aria-label="Adicionar anexo ao novo rascunho"
              type="file"
              multiple
              disabled={!isOnline}
              onChange={(event) => {
                setNewDraftAttachments(Array.from(event.target.files ?? []));
                event.currentTarget.value = "";
              }}
            />
            {newDraftAttachments.length ? (
              <p className="text-muted-foreground text-sm" role="status">
                Anexos selecionados:{" "}
                {newDraftAttachments.map((file) => file.name).join(", ")}
              </p>
            ) : null}
            <Button
              disabled={
                !isOnline ||
                createDraft.isPending ||
                createAttachmentUploadUrl.isPending ||
                addDraftAttachment.isPending
              }
              onClick={async () => {
                try {
                  const created = await createDraft.mutateAsync({
                    mailboxId,
                    to: parseRecipients(draftTo),
                    subject: draftSubject,
                    text: draftText,
                  });
                  setSelectedMessage(created.id);
                  setMobileReaderVisible(true);
                  const attachmentResults: boolean[] = [];
                  for (const file of newDraftAttachments) {
                    attachmentResults.push(
                      await uploadDraftAttachment(file, created.id),
                    );
                  }
                  const attachmentsUploaded = attachmentResults.every(Boolean);
                  await utils.mailbox.messages.invalidate();
                  setDraftTo("");
                  setDraftSubject("");
                  setDraftText("");
                  setNewDraftAttachments([]);
                  setNotice(
                    newDraftAttachments.length && attachmentsUploaded
                      ? `Rascunho salvo com ${newDraftAttachments.length} anexo(s).`
                      : newDraftAttachments.length
                        ? "Rascunho salvo, mas um ou mais anexos não foram adicionados."
                        : "Rascunho salvo.",
                  );
                } catch {
                  setNotice(
                    "Não foi possível salvar o rascunho. Verifique os destinatários.",
                  );
                }
              }}
            >
              Salvar rascunho
            </Button>
          </Card>
        </details>
      ) : null}
    </div>
  );
}
