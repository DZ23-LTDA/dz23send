import { randomBytes, scryptSync, timingSafeEqual } from "crypto";

export const createSecureHash = async (key: string) => {
  const data = new TextEncoder().encode(key);
  const salt = randomBytes(16).toString("hex");

  const derivedKey = scryptSync(data, salt, 64);

  return `${salt}:${derivedKey.toString("hex")}`;
};

export const verifySecureHash = async (key: string, hash: string) => {
  const data = new TextEncoder().encode(key);

  const [salt, storedHash] = hash.split(":");
  if (!salt || !storedHash || !/^[0-9a-f]{128}$/i.test(storedHash)) {
    return false;
  }
  const derivedKey = scryptSync(data, String(salt), 64);

  const expected = Buffer.from(storedHash, "hex");
  return (
    expected.length === derivedKey.length &&
    timingSafeEqual(expected, derivedKey)
  );
};
