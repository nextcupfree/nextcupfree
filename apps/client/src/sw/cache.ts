// Offline shell routing of the service worker.

export type CacheStrategy = "network-first-shell" | "cache-first" | "network-only";

/** App shell files cached at install time. */
export const shellUrls = ["/", "/manifest.webmanifest", "/icons/icon-192.png"];

export function cacheName(version: string): string {
  return `ncf-shell-${version}`;
}

/** API calls and the dev panel are never cached; hashed build assets are immutable. */
export function cacheStrategy(request: { method: string; mode: string; url: string }, origin: string): CacheStrategy {
  if (request.method !== "GET") return "network-only";
  const url = new URL(request.url);
  if (url.origin !== origin) return "network-only";
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/_dev/")) return "network-only";
  if (request.mode === "navigate") return "network-first-shell";
  if (url.pathname.startsWith("/assets/")) return "cache-first";
  return "network-only";
}
