import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "crypto";
import { promisify } from "util";

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;

export function validatePassword(value: unknown): string | null {
  const password = typeof value === "string" ? value : "";
  if (password.length < 8) return "Use a password with at least 8 characters.";
  if (password.length > 128) return "Password must be 128 characters or fewer.";
  return null;
}

export function validatePin(value: unknown): string | null {
  const pin = typeof value === "string" ? value : "";
  if (!/^\d{4,8}$/.test(pin)) return "Use a 4 to 8 digit PIN.";
  return null;
}

export async function hashMemberSecret(secret: string) {
  const salt = randomBytes(16).toString("base64");
  const hash = await scrypt(secret, salt, KEY_LENGTH) as Buffer;
  return { salt, hash: hash.toString("base64") };
}

export async function verifyMemberSecret(secret: string, salt: string | null, hash: string | null) {
  if (!salt || !hash) return false;
  try {
    const expected = Buffer.from(hash, "base64");
    const actual = await scrypt(secret, salt, expected.length) as Buffer;
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}
