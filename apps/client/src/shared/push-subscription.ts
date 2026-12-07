// Push subscription helpers shared by the page and the service worker (no DOM- or worker-only APIs).
import type { Schemas } from "@nextcupfree/sdk";

export type PushSubscriptionInput = Schemas["PushSubscriptionInput"]["subscription"];

/** `PushSubscription.toJSON()` → protocol shape; `null` when the browser omitted the keys. */
export function subscriptionInput(json: PushSubscriptionJSON): PushSubscriptionInput | null {
  const p256dh = json.keys?.["p256dh"];
  const auth = json.keys?.["auth"];
  if (!json.endpoint || !p256dh || !auth) return null;
  return { endpoint: json.endpoint, expirationTime: json.expirationTime ?? null, keys: { p256dh, auth } };
}

/** VAPID public key (base64url, from `GET /meta`) → `applicationServerKey`. */
export function base64UrlToUint8Array(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
