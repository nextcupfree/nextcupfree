// Offline shell routing of the service worker.

export type CacheStrategy = "network-first-shell" | "cache-first" | "network-only";

/** The page that opens every route of the app. */
export const pageUrl = "/";

/** How long a page load waits for the network before the saved page opens. */
export const navigationTimeoutMs = 3_000;

const shellPrefix = "ncf-shell-";

/** Optional code that is useless without a connection: the QR decoder of the scanner. */
const onlineOnly = /^jsQR-/;

/** The files of `/assets/` a build needs to start without a connection. */
export function shellAssets(files: readonly string[]): string[] {
  return files.filter((file) => /\.(js|css)$/.test(file) && !onlineOnly.test(file)).map((file) => `/assets/${file}`);
}

/** App shell files cached at install time: the page, its icon and manifest, and the built code. */
export function shellUrls(assets: readonly string[]): string[] {
  return [pageUrl, "/manifest.webmanifest", "/icons/icon-192.png", ...assets];
}

export function cacheName(version: string): string {
  return `${shellPrefix}${version}`;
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

/** Drops the caches of older versions, but only when this version can open offline itself. */
export async function dropOldShells(storage: CacheStorage, name: string): Promise<boolean> {
  if (!(await (await storage.open(name)).match(pageUrl))) return false;
  const old = (await storage.keys()).filter((key) => key.startsWith(shellPrefix) && key !== name);
  await Promise.all(old.map((key) => storage.delete(key)));
  return true;
}

/**
 * Downloads the shell of this version unless it is already complete, then drops the older ones. A failed
 * download changes nothing (`addAll` is atomic): the previous version keeps opening offline.
 */
export async function saveShell(storage: CacheStorage, name: string, urls: readonly string[]): Promise<boolean> {
  const cache = await storage.open(name);
  if (!(await cache.match(pageUrl))) {
    try {
      await cache.addAll([...urls]);
    } catch {
      return false;
    }
  }
  return dropOldShells(storage, name);
}

/** The page from the network, or the saved one when the network fails or does not answer in time. */
export async function pageResponse(network: Promise<Response>, saved: Promise<Response | undefined>, timeoutMs = navigationTimeoutMs): Promise<Response> {
  // Handled below; without this a failure before `saved` is read would count as unhandled.
  network.catch(() => undefined);
  const fallback = await saved.catch(() => undefined);
  if (!fallback) return network;
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), timeoutMs);
    network
      .catch(() => fallback)
      .then((response) => {
        clearTimeout(timer);
        resolve(response);
      });
  });
}
