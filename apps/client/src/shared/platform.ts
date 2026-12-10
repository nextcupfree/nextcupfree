// Browser and platform detection for push, install and in-app browser hints (pure functions over an env snapshot).

export type PlatformEnv = {
  userAgent: string;
  maxTouchPoints: number;
  /** Running as an installed app (Home Screen / standalone display mode). */
  standalone: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
  /** Telegram injects this bridge object into its in-app browser. */
  hasTelegramBridge: boolean;
};

export type InAppBrowser = "telegram" | "vk" | "instagram" | "facebook" | "google-app" | "yandex-app" | "android-webview";

/** User-Agent markers of in-app browsers: own cookies, no Web Push (docs/architecture.md). */
const inAppBrowsers: readonly (readonly [InAppBrowser, RegExp])[] = [
  ["telegram", /Telegram/i],
  ["vk", /VKAndroidApp|vkclient|com\.vkontakte/i],
  ["instagram", /Instagram/],
  ["facebook", /FBAN|FBAV|FB_IAB/],
  ["google-app", /\bGSA\//],
  ["yandex-app", /YaApp_|YandexSearch/],
  ["android-webview", /; wv\)/],
];

export function inAppBrowser(env: Pick<PlatformEnv, "userAgent" | "hasTelegramBridge">): InAppBrowser | null {
  if (env.hasTelegramBridge) return "telegram";
  for (const [name, pattern] of inAppBrowsers) if (pattern.test(env.userAgent)) return name;
  return null;
}

/** iPhone, iPod, iPad — including iPadOS, which reports a desktop Mac UA with touch. */
export function isIos(env: Pick<PlatformEnv, "userAgent" | "maxTouchPoints">): boolean {
  if (/iPhone|iPad|iPod/.test(env.userAgent)) return true;
  return /Macintosh/.test(env.userAgent) && env.maxTouchPoints > 1;
}

export function isAndroid(env: Pick<PlatformEnv, "userAgent">): boolean {
  return /Android/.test(env.userAgent);
}

/** Devices where Apple Wallet opens a `.pkpass`: iPhone, iPad and Mac. */
export function isAppleWalletPlatform(env: Pick<PlatformEnv, "userAgent" | "maxTouchPoints">): boolean {
  return isIos(env) || /Macintosh/.test(env.userAgent);
}

export type PushSupport =
  /** Web Push works here. */
  | "supported"
  /** iOS browser tab: push only in the Home Screen app (ADR-0008). */
  | "needs-install"
  /** Installed iOS app without Web Push: iOS older than 16.4. */
  | "update-ios"
  /** In-app browser or a browser without Web Push. */
  | "unsupported";

export function pushSupport(env: PlatformEnv): PushSupport {
  if (inAppBrowser(env)) return "unsupported";
  const apis = env.hasServiceWorker && env.hasPushManager && env.hasNotification;
  if (isIos(env)) {
    if (!env.standalone) return "needs-install";
    return apis ? "supported" : "update-ios";
  }
  return apis ? "supported" : "unsupported";
}

/** Snapshot of the current browser. */
export function currentPlatformEnv(): PlatformEnv {
  const nav = navigator as Navigator & { standalone?: boolean };
  const standalone = nav.standalone === true || (typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches);
  return {
    userAgent: nav.userAgent,
    maxTouchPoints: nav.maxTouchPoints ?? 0,
    standalone,
    hasServiceWorker: "serviceWorker" in nav,
    hasPushManager: "PushManager" in window,
    hasNotification: "Notification" in window,
    hasTelegramBridge: "TelegramWebviewProxy" in window,
  };
}
