// Guest app service worker. Built separately by `vite.sw.config.ts` into `/service-worker.js`.
const sw = globalThis as unknown as ServiceWorkerGlobalScope;

sw.addEventListener("install", () => {
  void sw.skipWaiting();
});

sw.addEventListener("activate", (event) => {
  event.waitUntil(sw.clients.claim());
});

export {};
