// Registers the service worker (push, notification clicks, offline shell).

/**
 * Production serves the classic bundle `/service-worker.js`; in dev Vite serves the TypeScript
 * source at the same URL (see `vite.config.ts`) as a module worker.
 */
export function registerServiceWorker(): void {
  if (!("serviceWorker" in navigator)) return;
  const options: RegistrationOptions = import.meta.env.DEV ? { type: "module", scope: "/" } : { scope: "/" };
  navigator.serviceWorker.register("/service-worker.js", options).catch((error: unknown) => {
    if (import.meta.env.DEV) console.warn("[client] service worker registration failed", error instanceof Error ? error.name : typeof error);
  });
}
