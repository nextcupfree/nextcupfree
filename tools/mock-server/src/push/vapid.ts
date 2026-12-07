// Ephemeral VAPID key pair so browsers can create Push subscriptions during development.
// The mock never delivers pushes; the private key never leaves the process.
import { generateKeyPairSync } from "node:crypto";

export function generateVapidPublicKey(): string {
  const { publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = publicKey.export({ format: "jwk" });
  const x = Buffer.from(jwk.x ?? "", "base64url");
  const y = Buffer.from(jwk.y ?? "", "base64url");
  // Uncompressed EC point: 0x04 || X || Y, base64url as `applicationServerKey` expects.
  return Buffer.concat([Buffer.from([4]), x, y]).toString("base64url");
}
