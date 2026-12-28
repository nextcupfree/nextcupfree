// Guest app service worker: Web Push, notification clicks, subscription renewal and an offline shell.
// Built separately by `vite.sw.config.ts` into `/service-worker.js`. Logs nothing (payloads carry tokens).
import { createClient } from "@nextcupfree/sdk";
import { base64UrlToUint8Array, subscriptionInput } from "./shared/push-subscription.ts";
import { cacheName, cacheStrategy, dropOldShells, pageResponse, pageUrl, saveShell, shellUrls } from "./sw/cache.ts";
import { clickUrl, notificationFor } from "./sw/notifications.ts";

const sw = globalThis as unknown as ServiceWorkerGlobalScope;
const shell = cacheName(__CACHE_VERSION__);
const urls = shellUrls(__SHELL_ASSETS__);

/** `pushsubscriptionchange` is not in every WebWorker lib (and WebKit never fires it). */
type PushSubscriptionChangeEvent = ExtendableEvent & { oldSubscription?: PushSubscription | null };

// A failed download must not stop the installation: notifications work without the offline shell.
sw.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(shell)
      .then((cache) => cache.addAll(urls))
      .catch(() => undefined)
      .then(() => sw.skipWaiting()),
  );
});

// The old version's cache goes only when the new one is complete. Nothing is downloaded here: a slow network must not delay notifications.
sw.addEventListener("activate", (event) => {
  event.waitUntil(
    dropOldShells(caches, shell)
      .catch(() => false)
      .then(() => sw.clients.claim()),
  );
});

sw.addEventListener("fetch", (event) => {
  const strategy = cacheStrategy(event.request, sw.location.origin);
  if (strategy === "network-only") return;
  if (strategy === "network-first-shell") {
    const network = fetch(event.request);
    event.respondWith(pageResponse(network, caches.match(pageUrl)));
    // Downloads what an earlier try could not, while the network answers.
    event.waitUntil(network.then(() => saveShell(caches, shell, urls)).catch(() => false));
    return;
  }
  event.respondWith(
    caches.match(event.request, { ignoreVary: true }).then(
      (cached) =>
        cached ??
        fetch(event.request).then(async (response) => {
          if (response.ok) await (await caches.open(shell)).put(event.request, response.clone());
          return response;
        }),
    ),
  );
});

sw.addEventListener("push", (event) => {
  let data: unknown = null;
  try {
    data = event.data?.json() ?? null;
  } catch {
    data = null;
  }
  const { title, options } = notificationFor(data);
  event.waitUntil(sw.registration.showNotification(title, options));
});

sw.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = clickUrl(event.notification.data, sw.location.origin);
  event.waitUntil(openOrFocus(target));
});

async function openOrFocus(target: string): Promise<void> {
  const url = new URL(target, sw.location.origin);
  if (url.origin === sw.location.origin) {
    const windows = await sw.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find((client) => new URL(client.url).origin === sw.location.origin);
    if (existing) {
      const focused = await existing.focus();
      await focused.navigate(url.href);
      return;
    }
  }
  await sw.clients.openWindow(url.href);
}

sw.addEventListener("pushsubscriptionchange", (event) => {
  const change = event as PushSubscriptionChangeEvent;
  change.waitUntil(renewSubscription(change.oldSubscription ?? null));
});

/** Resubscribes with the same VAPID key and reports the new subscription (consents stay on the server). */
async function renewSubscription(old: PushSubscription | null): Promise<void> {
  const api = createClient({ baseUrl: "/api/v1" });
  let key: BufferSource | null = old?.options.applicationServerKey ?? null;
  if (!key) {
    const meta = await api.meta();
    if (!meta.vapidPublicKey) return;
    key = base64UrlToUint8Array(meta.vapidPublicKey);
  }
  const subscription = await sw.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const input = subscriptionInput(subscription.toJSON());
  if (input) await api.guest.subscribePush({ subscription: input });
}
