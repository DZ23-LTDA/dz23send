import {
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";

function readableApiError(value: unknown, fallback: string) {
  if (typeof value === "string" && value.trim()) return value;
  if (value && typeof value === "object") {
    const record = value as {
      message?: unknown;
      error?: unknown;
      code?: unknown;
    };
    for (const candidate of [record.message, record.error, record.code]) {
      if (typeof candidate === "string" && candidate.trim()) return candidate;
    }
  }
  return fallback;
}

export async function authenticateWithPasskey() {
  const optionsResponse = await fetch(
    "/api/auth/passkeys/authenticate/options",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
    },
  );
  const options = (await optionsResponse.json()) as {
    error?: string;
    challengeId?: string;
  } & Record<string, unknown>;
  if (!optionsResponse.ok) {
    throw new Error(
      readableApiError(
        options.error,
        "Não foi possível iniciar a chave de acesso",
      ),
    );
  }
  const { challengeId, ...optionsJSON } = options;
  const assertion = await startAuthentication({
    optionsJSON: optionsJSON as never,
  });
  const verifyResponse = await fetch("/api/auth/passkeys/authenticate/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ response: assertion, challengeId }),
  });
  const result = (await verifyResponse.json()) as { error?: string };
  if (!verifyResponse.ok) {
    throw new Error(
      readableApiError(result.error, "A chave de acesso foi rejeitada"),
    );
  }
}

export async function registerPasskey(name?: string) {
  const optionsResponse = await fetch("/api/auth/passkeys/register/options", {
    method: "POST",
    headers: { "content-type": "application/json" },
  });
  const options = (await optionsResponse.json()) as {
    error?: string;
    challengeId?: string;
  } & Record<string, unknown>;
  if (!optionsResponse.ok) {
    throw new Error(
      readableApiError(options.error, "Não foi possível iniciar o cadastro"),
    );
  }
  const { challengeId, ...optionsJSON } = options;
  const registration = await startRegistration({
    optionsJSON: optionsJSON as never,
  });
  const verifyResponse = await fetch("/api/auth/passkeys/register/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ response: registration, name, challengeId }),
  });
  const result = (await verifyResponse.json()) as { error?: string };
  if (!verifyResponse.ok) {
    throw new Error(
      readableApiError(result.error, "O cadastro da chave foi rejeitado"),
    );
  }
}

export async function completePasskeyStepUp(action: string) {
  const optionsResponse = await fetch("/api/auth/passkeys/step-up/options", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action }),
  });
  const options = (await optionsResponse.json()) as {
    error?: string;
    challengeId?: string;
  } & Record<string, unknown>;
  if (!optionsResponse.ok) {
    throw new Error(
      readableApiError(options.error, "Confirmação adicional necessária"),
    );
  }
  const { challengeId, ...optionsJSON } = options;
  const assertion = await startAuthentication({
    optionsJSON: optionsJSON as never,
  });
  const verifyResponse = await fetch("/api/auth/passkeys/step-up/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, response: assertion, challengeId }),
  });
  const result = (await verifyResponse.json()) as {
    token?: string;
    error?: string;
  };
  if (!verifyResponse.ok || !result.token) {
    throw new Error(
      readableApiError(result.error, "Confirmação adicional rejeitada"),
    );
  }
  return result.token;
}
