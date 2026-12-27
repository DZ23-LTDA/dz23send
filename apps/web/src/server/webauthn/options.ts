import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
} from "@simplewebauthn/server";
import type { PasskeyCredential } from "@prisma/client";
import { getWebAuthnConfig } from "./config";

export async function createRegistrationOptions(args: {
  userId: number;
  userName: string;
  displayName?: string;
  credentials: Pick<PasskeyCredential, "credentialId" | "transports">[];
}) {
  const { rpID } = getWebAuthnConfig();
  return generateRegistrationOptions({
    rpName: "DZ23SEND",
    rpID,
    userID: new TextEncoder().encode(String(args.userId)),
    userName: args.userName,
    userDisplayName: args.displayName ?? args.userName,
    excludeCredentials: args.credentials.map((credential) => ({
      id: credential.credentialId,
      transports: credential.transports,
    })),
    // Deliberately omit authenticatorAttachment: hybrid/QR and local devices
    // must both remain available. UV is preferred, not required.
    authenticatorSelection: {
      // Passwordless login starts without an email and therefore uses a
      // discoverable credential. Cross-device/QR and local authenticators
      // remain available because authenticatorAttachment is still omitted.
      residentKey: "required",
      userVerification: "preferred",
    },
  });
}

export async function createAuthenticationOptions(
  credentials?: Pick<PasskeyCredential, "credentialId" | "transports">[],
) {
  const { rpID } = getWebAuthnConfig();
  return generateAuthenticationOptions({
    rpID,
    allowCredentials: credentials?.map((credential) => ({
      id: credential.credentialId,
      transports: credential.transports,
    })),
    userVerification: "preferred",
  });
}
