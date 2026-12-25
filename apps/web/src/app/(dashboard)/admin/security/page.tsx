"use client";

import { useEffect, useState } from "react";

type MfaState = {
  enrolled: boolean;
  loading: boolean;
  error: string | null;
};

export default function AdminSecurityPage() {
  const [state, setState] = useState<MfaState>({
    enrolled: false,
    loading: true,
    error: null,
  });
  const [code, setCode] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [uri, setUri] = useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function loadStatus() {
    const response = await fetch("/api/admin/mfa", { cache: "no-store" });
    if (!response.ok) {
      setState({
        enrolled: false,
        loading: false,
        error: "Acesso não autorizado.",
      });
      return;
    }
    const data = (await response.json()) as { enrolled?: boolean };
    setState({ enrolled: Boolean(data.enrolled), loading: false, error: null });
  }

  useEffect(() => {
    void loadStatus().catch(() =>
      setState({
        enrolled: false,
        loading: false,
        error: "Não foi possível consultar o estado do MFA.",
      }),
    );
  }, []);

  async function submit(action: "enroll" | "confirm" | "verify") {
    setBusy(true);
    setState((current) => ({ ...current, error: null }));
    try {
      const response = await fetch("/api/admin/mfa", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, ...(code ? { code } : {}) }),
      });
      const data = (await response.json()) as {
        error?: string;
        otpauthUri?: string;
        secret?: string;
        recoveryCodes?: string[];
        verified?: boolean;
      };
      if (!response.ok) {
        setState((current) => ({
          ...current,
          error: data.error ?? "Não foi possível concluir a operação.",
        }));
        return;
      }
      if (data.otpauthUri) setUri(data.otpauthUri);
      if (data.secret) setSecret(data.secret);
      if (data.recoveryCodes) setRecoveryCodes(data.recoveryCodes);
      if (data.verified || data.recoveryCodes) {
        setState({ enrolled: true, loading: false, error: null });
        setCode("");
      }
    } catch {
      setState((current) => ({
        ...current,
        error: "Não foi possível alcançar o endpoint de MFA.",
      }));
    } finally {
      setBusy(false);
    }
  }

  if (state.loading) return <p>Carregando segurança…</p>;
  if (state.error === "Acesso não autorizado.") return <p>{state.error}</p>;

  return (
    <section className="max-w-2xl space-y-6" aria-labelledby="security-title">
      <div>
        <h2 id="security-title" className="text-xl font-semibold">
          Segurança administrativa
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          O TOTP é obrigatório para ações de administrador em produção. O código
          fica vinculado à sessão atual e não é uma autorização local.
        </p>
      </div>

      <div className="rounded-lg border p-5">
        <p className="font-medium">
          Estado: {state.enrolled ? "MFA configurado" : "MFA não configurado"}
        </p>
        {!state.enrolled ? (
          <button
            type="button"
            className="mt-4 rounded-md bg-primary px-4 py-2 text-primary-foreground"
            disabled={busy}
            onClick={() => void submit("enroll")}
          >
            {busy ? "Preparando…" : "Iniciar configuração"}
          </button>
        ) : null}
        {uri ? (
          <div className="mt-5 space-y-3 text-sm">
            <p>
              Adicione esta URI ao seu autenticador. Ela é exibida somente
              durante esta configuração:
            </p>
            <textarea
              readOnly
              className="min-h-24 w-full rounded-md border bg-muted p-2 font-mono text-xs"
              value={uri}
              aria-label="URI TOTP"
            />
            {secret ? (
              <p>
                Chave manual: <code className="font-mono">{secret}</code>
              </p>
            ) : null}
            <label className="block font-medium" htmlFor="mfa-code">
              Código de seis dígitos
            </label>
            <input
              id="mfa-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              pattern="[0-9]{6}"
              className="rounded-md border p-2"
              value={code}
              onChange={(event) =>
                setCode(event.target.value.replace(/\D/g, ""))
              }
            />
            <button
              type="button"
              className="ml-3 rounded-md bg-primary px-4 py-2 text-primary-foreground"
              disabled={busy || code.length !== 6}
              onClick={() => void submit("confirm")}
            >
              Confirmar TOTP
            </button>
          </div>
        ) : null}
        {state.enrolled && !uri ? (
          <div className="mt-5 space-y-3">
            <label className="block font-medium" htmlFor="mfa-verify-code">
              Código TOTP ou recovery code
            </label>
            <input
              id="mfa-verify-code"
              inputMode="text"
              autoComplete="one-time-code"
              className="rounded-md border p-2 font-mono"
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
            <button
              type="button"
              className="ml-3 rounded-md bg-primary px-4 py-2 text-primary-foreground"
              disabled={busy || code.length < 6}
              onClick={() => void submit("verify")}
            >
              Verificar sessão
            </button>
          </div>
        ) : null}
      </div>

      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
      {recoveryCodes.length ? (
        <div className="rounded-lg border border-amber-500 p-5">
          <h3 className="font-semibold">Recovery codes — salve offline</h3>
          <p className="mt-2 text-sm">
            Estes códigos são mostrados uma única vez. Cada um pode ser usado
            apenas uma vez; não os coloque em tickets, logs ou no repositório.
          </p>
          <pre className="mt-3 rounded-md bg-muted p-3 font-mono text-sm">
            {recoveryCodes.join("\\n")}
          </pre>
        </div>
      ) : null}
    </section>
  );
}
