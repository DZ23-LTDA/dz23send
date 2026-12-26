"use client";

import { useEffect, useState } from "react";
import { Button } from "@usesend/ui/src/button";
import { registerPasskey } from "~/lib/webauthn";

type Passkey = {
  id: string;
  name: string;
  deviceType: string | null;
  createdAt: string;
  lastUsedAt: string | null;
};

export default function AccountSecurity() {
  const [passkeys, setPasskeys] = useState<Passkey[]>([]);
  const [busy, setBusy] = useState(false);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function load() {
    const response = await fetch("/api/auth/passkeys");
    if (response.ok) setPasskeys((await response.json()) as Passkey[]);
  }
  useEffect(() => {
    void load();
  }, []);

  async function addPasskey() {
    setBusy(true);
    setMessage(null);
    try {
      await registerPasskey();
      setMessage("Chave de acesso adicionada.");
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Não foi possível adicionar a chave.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function removePasskey(id: string) {
    if (!window.confirm("Remover esta chave de acesso?")) return;
    const response = await fetch("/api/auth/passkeys", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id }),
    });
    const result = (await response.json()) as { error?: string };
    setMessage(
      response.ok
        ? "Chave removida."
        : (result.error ?? "Não foi possível remover a chave."),
    );
    if (response.ok) await load();
  }

  async function generateRecoveryCodes() {
    if (
      !window.confirm(
        "Gerar novos códigos? Os códigos anteriores deixarão de funcionar.",
      )
    )
      return;
    setRecoveryBusy(true);
    setMessage(null);
    setRecoveryCodes(null);
    try {
      const response = await fetch("/api/auth/recovery-codes", {
        method: "POST",
      });
      const result = (await response.json()) as {
        codes?: string[];
        error?: string;
      };
      if (!response.ok || !result.codes) {
        throw new Error(
          result.error ?? "Não foi possível gerar os códigos de recuperação.",
        );
      }
      setRecoveryCodes(result.codes);
      setMessage(
        "Códigos gerados. Guarde-os em um local seguro; eles não serão exibidos novamente.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Não foi possível gerar os códigos de recuperação.",
      );
    } finally {
      setRecoveryBusy(false);
    }
  }

  return (
    <section className="max-w-2xl space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Chaves de acesso</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Use Face ID, digital, Windows Hello ou uma chave em outro dispositivo.
          Chaves em PC compartilhado não são recomendadas.
        </p>
      </div>
      <Button type="button" onClick={() => void addPasskey()} disabled={busy}>
        {busy ? "Aguardando confirmação..." : "Adicionar nova chave de acesso"}
      </Button>
      {message ? (
        <p role="status" className="text-sm">
          {message}
        </p>
      ) : null}
      <div className="space-y-3">
        {passkeys.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhuma chave cadastrada.
          </p>
        ) : null}
        {passkeys.map((passkey) => (
          <div
            key={passkey.id}
            className="flex items-center justify-between rounded-md border p-4"
          >
            <div>
              <p className="font-medium">{passkey.name}</p>
              <p className="text-sm text-muted-foreground">
                {passkey.deviceType ?? "dispositivo"} · criada em{" "}
                {new Date(passkey.createdAt).toLocaleDateString()}
              </p>
              <p className="text-xs text-muted-foreground">
                {passkey.lastUsedAt
                  ? `Último uso: ${new Date(passkey.lastUsedAt).toLocaleString()}`
                  : "Ainda não usada"}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => void removePasskey(passkey.id)}
            >
              Remover
            </Button>
          </div>
        ))}
      </div>
      <div className="space-y-3 rounded-md border p-4">
        <div>
          <h3 className="font-medium">Códigos de recuperação</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Use um código quando perder seus dispositivos. Gerar novos códigos
            invalida os anteriores.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => void generateRecoveryCodes()}
          disabled={recoveryBusy}
        >
          {recoveryBusy ? "Gerando..." : "Gerar novos códigos"}
        </Button>
        {recoveryCodes ? (
          <div role="alert" className="space-y-2 rounded-md bg-muted p-3">
            <p className="text-sm font-medium">
              Guarde estes códigos agora. Eles serão mostrados somente uma vez.
            </p>
            <pre className="overflow-x-auto text-sm">
              {recoveryCodes.join("\n")}
            </pre>
          </div>
        ) : null}
      </div>
    </section>
  );
}
