import { createHmac, timingSafeEqual } from "node:crypto";

export const MAX_FORWARDING_HOPS = 5;
export const MAX_FORWARDING_DESTINATIONS = 10;
const MAX_ROUTE_MESSAGE_ID_LENGTH = 128;
const MAX_ROUTE_HISTORY_ENTRY_LENGTH = 320;

const TOKEN_VERSION = "v1";

export type RouteTokenPayload = {
  tenantId: number;
  messageId: string;
  hop: number;
  history: string[];
};

export type ForwardingAliasRoute = {
  address: string;
  enabled: boolean;
  destinations: Array<{
    email: string;
    verifiedAt: Date | null;
  }>;
};

export type ForwardingRouteInput = {
  tenantId: number;
  messageId: string;
  secret: string;
  routeToken?: string;
  routingHistory?: string[];
};

export type ForwardingRouteResult = {
  recipients: string[];
  hop: number;
  routeToken: string;
  routingHistory: string[];
};

function normalizeAddress(value: string) {
  return value.trim().toLowerCase();
}

function normalizeAndValidateHistory(history: string[]) {
  if (history.length > MAX_FORWARDING_HOPS) invalidRoute();
  const normalized = history.map((entry) => {
    if (
      typeof entry !== "string" ||
      entry.trim().length === 0 ||
      entry.length > MAX_ROUTE_HISTORY_ENTRY_LENGTH
    ) {
      invalidRoute();
    }
    return normalizeAddress(entry);
  });
  if (new Set(normalized).size !== normalized.length) {
    invalidRoute("FORWARDING_LOOP_DETECTED");
  }
  return normalized;
}

function encodePayload(payload: RouteTokenPayload) {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function signPayload(encodedPayload: string, secret: string) {
  return createHmac("sha256", secret)
    .update(`${TOKEN_VERSION}.${encodedPayload}`)
    .digest("base64url");
}

function invalidRoute(message = "Invalid forwarding route token"): never {
  throw new Error(message);
}

export function createForwardingRouteToken(
  payload: RouteTokenPayload,
  secret: string,
) {
  if (!secret) invalidRoute("Forwarding route secret is required");
  if (
    !Number.isInteger(payload.tenantId) ||
    !payload.messageId ||
    payload.messageId.length > MAX_ROUTE_MESSAGE_ID_LENGTH
  ) {
    invalidRoute();
  }
  if (
    !Number.isInteger(payload.hop) ||
    payload.hop < 0 ||
    payload.hop >= MAX_FORWARDING_HOPS ||
    !Array.isArray(payload.history)
  ) {
    invalidRoute();
  }

  const encodedPayload = encodePayload({
    ...payload,
    history: normalizeAndValidateHistory(payload.history),
  });
  return `${TOKEN_VERSION}.${encodedPayload}.${signPayload(encodedPayload, secret)}`;
}

export function verifyForwardingRouteToken(token: string, secret: string) {
  if (!secret) invalidRoute("Forwarding route secret is required");
  if (token.length > 8192) invalidRoute();
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== TOKEN_VERSION) invalidRoute();

  const encodedPayload = parts[1]!;
  const receivedSignature = parts[2]!;
  const expectedSignature = signPayload(encodedPayload, secret);
  const received = Buffer.from(receivedSignature, "base64url");
  const expected = Buffer.from(expectedSignature, "base64url");
  if (
    received.length !== expected.length ||
    !timingSafeEqual(received, expected)
  ) {
    invalidRoute();
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as RouteTokenPayload;
    if (
      !Number.isInteger(payload.tenantId) ||
      typeof payload.messageId !== "string" ||
      payload.messageId.length === 0 ||
      payload.messageId.length > MAX_ROUTE_MESSAGE_ID_LENGTH ||
      !Number.isInteger(payload.hop) ||
      payload.hop < 0 ||
      payload.hop >= MAX_FORWARDING_HOPS ||
      !Array.isArray(payload.history) ||
      payload.history.length > MAX_FORWARDING_HOPS
    ) {
      invalidRoute();
    }
    return {
      ...payload,
      history: normalizeAndValidateHistory(payload.history),
    };
  } catch {
    invalidRoute();
  }
}

export function resolveForwardingRecipients(
  alias: ForwardingAliasRoute,
  input: ForwardingRouteInput,
): ForwardingRouteResult {
  const aliasAddress = normalizeAddress(alias.address);
  if (!alias.enabled) throw new Error("FORWARDING_ALIAS_DISABLED");

  const priorToken = input.routeToken
    ? verifyForwardingRouteToken(input.routeToken, input.secret)
    : undefined;
  if (priorToken) {
    if (
      priorToken.tenantId !== input.tenantId ||
      priorToken.messageId !== input.messageId
    ) {
      throw new Error("FORWARDING_ROUTE_CONTEXT_MISMATCH");
    }
    if (priorToken.history.includes(aliasAddress)) {
      throw new Error("FORWARDING_LOOP_DETECTED");
    }
  }

  const hop = (priorToken?.hop ?? -1) + 1;
  if (hop >= MAX_FORWARDING_HOPS) {
    throw new Error("FORWARDING_HOP_LIMIT");
  }

  const routingHistory = [
    ...(priorToken?.history ?? input.routingHistory ?? []).map(
      normalizeAddress,
    ),
    aliasAddress,
  ];
  if (routingHistory.length > MAX_FORWARDING_HOPS) {
    throw new Error("FORWARDING_HOP_LIMIT");
  }
  if (new Set(routingHistory).size !== routingHistory.length) {
    throw new Error("FORWARDING_LOOP_DETECTED");
  }

  const recipients = [
    ...new Set(
      alias.destinations
        .filter(({ verifiedAt }) => verifiedAt !== null)
        .map(({ email }) => normalizeAddress(email))
        .filter((email) => email && email !== aliasAddress),
    ),
  ];
  if (recipients.length === 0)
    throw new Error("NO_VERIFIED_FORWARDING_DESTINATIONS");
  if (recipients.length > MAX_FORWARDING_DESTINATIONS) {
    throw new Error("FORWARDING_DESTINATION_LIMIT");
  }

  return {
    recipients,
    hop,
    routingHistory,
    routeToken: createForwardingRouteToken(
      {
        tenantId: input.tenantId,
        messageId: input.messageId,
        hop,
        history: routingHistory,
      },
      input.secret,
    ),
  };
}
