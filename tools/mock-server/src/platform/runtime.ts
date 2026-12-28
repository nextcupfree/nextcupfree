// What the mock takes from Node: randomness, hashes and the VAPID key. Imported as `#runtime`;
// browsers get `runtime.browser.ts` (package.json `imports`).
import { createHash, generateKeyPairSync, randomBytes as nodeRandomBytes, randomInt as nodeRandomInt, timingSafeEqual } from "node:crypto";
import { concatBytes, toBase64Url } from "./bytes.ts";

export const randomBytes = (size: number): Uint8Array => new Uint8Array(nodeRandomBytes(size));

/** A random integer from `min` up to, not including, `max`. */
export const randomInt = (min: number, max: number): number => nodeRandomInt(min, max);

/** Hash used as an in-memory key (tokens, idempotent requests). */
export const digest = (value: string | Uint8Array): string => createHash("sha256").update(value).digest("hex");

export const sameText = (a: string, b: string): boolean => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Ephemeral VAPID public key, so browsers can create Push subscriptions; the mock never delivers pushes. */
export function generateVapidPublicKey(): string {
  const jwk = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).publicKey.export({ format: "jwk" });
  // Uncompressed EC point: 0x04 || X || Y, base64url as `applicationServerKey` expects.
  return toBase64Url(concatBytes([Uint8Array.of(4), Buffer.from(jwk.x ?? "", "base64url"), Buffer.from(jwk.y ?? "", "base64url")]));
}
