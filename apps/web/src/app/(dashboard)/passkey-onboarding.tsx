"use client";

import { useEffect, useState } from "react";
import { Button } from "@usesend/ui/src/button";
import { registerPasskey } from "~/lib/webauthn";

export function PasskeyOnboarding() {
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    void fetch("/api/auth/passkeys/onboarding").then(async (response) => {
      if (response.ok) setPending(Boolean((await response.json()).pending));
    });
  }, []);
  if (!pending) return null;
  async function dismiss() {
    await fetch("/api/auth/passkeys/onboarding", { method: "POST" });
    setPending(false);
  }
  async function create() {
    setBusy(true);
    setMessage(null);
    try {
      await registerPasskey();
      await dismiss();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Não foi possível criar a chave de acesso.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      role="dialog"
      aria-label="Criar chave de acesso"
      className="mb-6 rounded-lg border bg-card p-5 shadow-sm"
    >
      <h2 className="font-semibold">
        Proteja sua conta com uma chave de acesso
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Cadastre este aparelho ou use o QR Code para cadastrar seu celular como
        backup.
      </p>
      <div className="mt-4 flex gap-2">
        <Button type="button" onClick={() => void create()} disabled={busy}>
          {busy ? "Aguardando confirmação..." : "Criar chave de acesso"}
        </Button>
        <Button type="button" variant="outline" onClick={() => void dismiss()}>
          Agora não
        </Button>
      </div>
      {message ? (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {message}
        </p>
      ) : null}
    </div>
  );
}
