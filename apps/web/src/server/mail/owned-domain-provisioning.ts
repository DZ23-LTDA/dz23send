import { createHash, randomBytes } from "node:crypto";
import { createDkimKeyMaterial } from "./owned-dkim-authority";
import { encryptDkimPrivateKey } from "./dkim-key-crypto";

export type OwnedDomainProvisioning = {
  verificationToken: string;
  verificationTokenHash: string;
  selector: string;
  version: number;
  publicKey: string;
  privateKeyCiphertext: string;
};

/**
 * Generates the tenant-scoped DKIM identity used by the DZ23-operated MTA.
 * Plaintext private material is returned only long enough for encryption and
 * is never part of the persistence shape.
 */
export function provisionOwnedDomainDkim(input: {
  teamId: number;
  domain: string;
  masterKey: string;
  selector?: string;
  version?: number;
}): OwnedDomainProvisioning {
  const material = createDkimKeyMaterial({
    tenantId: input.teamId,
    domain: input.domain,
    selector: input.selector ?? "dz23",
    version: input.version ?? 1,
    state: "ACTIVE",
  });

  const verificationToken = randomBytes(24).toString("hex");

  return {
    verificationToken,
    verificationTokenHash: createHash("sha256")
      .update(verificationToken, "utf8")
      .digest("hex"),
    selector: material.selector,
    version: material.version,
    publicKey: material.publicKeyBase64,
    privateKeyCiphertext: encryptDkimPrivateKey(
      material.privateKeyPem,
      input.masterKey,
    ),
  };
}
