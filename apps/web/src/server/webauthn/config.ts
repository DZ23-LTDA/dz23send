import { env } from "~/env";

export type WebAuthnConfig = {
  rpID: string;
  origin: string;
};

/**
 * The RP ID and origin are deployment configuration, never client input.
 * Keeping this check centralized avoids accepting a challenge for another host.
 */
export function getWebAuthnConfig(): WebAuthnConfig {
  const origin = new URL(env.DZ23_WEBAUTHN_ORIGIN);
  const rpID = env.DZ23_WEBAUTHN_RP_ID.toLowerCase().replace(/\.$/, "");

  const localSimulator =
    env.DZ23_WEBAUTHN_LOCAL_SIMULATOR &&
    origin.hostname.toLowerCase() === "localhost" &&
    rpID === "localhost";

  if (
    origin.protocol !== "https:" &&
    env.NODE_ENV === "production" &&
    !localSimulator
  ) {
    throw new Error("WebAuthn production origin must use HTTPS");
  }

  const originHost = origin.hostname.toLowerCase().replace(/\.$/, "");
  if (
    env.NODE_ENV === "production" &&
    originHost !== rpID &&
    !originHost.endsWith(`.${rpID}`)
  ) {
    throw new Error("WebAuthn origin host must be the RP ID or a subdomain");
  }

  return { rpID, origin: origin.origin };
}

export function assertWebAuthnResponseBoundary(
  expected: WebAuthnConfig,
  actual: { origin?: string; rpID?: string },
) {
  if (actual.origin !== expected.origin || actual.rpID !== expected.rpID) {
    throw new Error("WebAuthn origin or RP ID mismatch");
  }
}
