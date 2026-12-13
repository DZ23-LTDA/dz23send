import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;

function deriveKey(masterKey: string) {
  if (masterKey.trim().length < 32) {
    throw new Error("DKIM master key must be at least 32 characters");
  }
  return createHash("sha256").update(masterKey, "utf8").digest();
}

export function encryptDkimPrivateKey(privateKeyPem: string, masterKey: string) {
  if (!privateKeyPem.includes("BEGIN PRIVATE KEY")) {
    throw new Error("Invalid DKIM private key material");
  }
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, deriveKey(masterKey), iv);
  const ciphertext = Buffer.concat([
    cipher.update(privateKeyPem, "utf8"),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), ciphertext]
    .map((part) => part.toString("base64url"))
    .join(".");
}

export function decryptDkimPrivateKey(ciphertextValue: string, masterKey: string) {
  const [ivValue, tagValue, encryptedValue] = ciphertextValue.split(".");
  if (!ivValue || !tagValue || !encryptedValue) {
    throw new Error("Invalid encrypted DKIM key");
  }
  const decipher = createDecipheriv(
    ALGORITHM,
    deriveKey(masterKey),
    Buffer.from(ivValue, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagValue, "base64url"));
  const privateKeyPem = Buffer.concat([
    decipher.update(Buffer.from(encryptedValue, "base64url")),
    decipher.final(),
  ]).toString("utf8");
  if (!privateKeyPem.includes("BEGIN PRIVATE KEY")) {
    throw new Error("Decrypted DKIM key is invalid");
  }
  return privateKeyPem;
}
