// Opaque identifiers and unguessable tokens.
import { randomBytes, randomUUID } from "node:crypto";

export function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replaceAll("-", "")}`;
}

/** URL-safe random token (`bytes` of entropy). */
export function newToken(bytes = 24): string {
  return randomBytes(bytes).toString("base64url");
}

const codeAlphabet = "abcdefghjkmnpqrstuvwxyz23456789";

/** Short human-friendly random code (Register code, Guest code). */
export function newCode(length: number): string {
  const bytes = randomBytes(length);
  let out = "";
  for (const b of bytes) out += codeAlphabet[b % codeAlphabet.length];
  return out;
}
