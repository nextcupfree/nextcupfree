// The only fake of the E2E suite: Chromium under Playwright has no push service, so
// `PushManager.subscribe()` would reject. The page gets a fake PushSubscription instead;
// everything around it (permission, service worker, consent, `subscribePush` to the mock)
// stays real. The mock records notifications and never delivers them.
import type { BrowserContext } from "@playwright/test";

/** Uncompressed P-256 public key (65 bytes) and auth secret (16 bytes), base64url. Test-only values. */
const p256dh = "BLG7nV0uOvhfr75w2hFw13izuNC3srANwJCe51t15VC6Um76VXkt1QFOJ23jz8wf5FJiA-ozKBLqF6joPSqaG8Q";
const auth = "Wq69AuCjee4u1q7fjNLBdQ";

/** Runs in the page before any app script; serialized by Playwright, so it must be self-contained. */
function stubPushManager(keys: { p256dh: string; auth: string }): void {
  if (typeof PushManager === "undefined") return;
  const storageKey = "ncf.e2e.pushSubscription";

  const decode = (value: string): ArrayBuffer => {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  };

  const fake = (json: PushSubscriptionJSON): PushSubscription =>
    ({
      endpoint: json.endpoint ?? "",
      expirationTime: null,
      options: { userVisibleOnly: true, applicationServerKey: null },
      getKey: (name: PushEncryptionKeyName) => decode(name === "p256dh" ? keys.p256dh : keys.auth),
      toJSON: () => json,
      unsubscribe: async () => {
        localStorage.removeItem(storageKey);
        return true;
      },
    }) as unknown as PushSubscription;

  PushManager.prototype.getSubscription = async function getSubscription() {
    const saved = localStorage.getItem(storageKey);
    return saved ? fake(JSON.parse(saved) as PushSubscriptionJSON) : null;
  };
  PushManager.prototype.subscribe = async function subscribe() {
    const json: PushSubscriptionJSON = { endpoint: `https://push.invalid/e2e/${crypto.randomUUID()}`, expirationTime: null, keys };
    localStorage.setItem(storageKey, JSON.stringify(json));
    return fake(json);
  };
}

export async function installPushStub(context: BrowserContext): Promise<void> {
  await context.addInitScript(stubPushManager, { p256dh, auth });
}
