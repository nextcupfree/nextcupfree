import { describe, expect, it } from "vitest";
import { inAppBrowser, isAndroid, isAppleWalletPlatform, isIos, pushSupport, type PlatformEnv } from "./platform.ts";

const ua = {
  iosSafari: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
  ipados: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
  androidChrome: "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  desktopChrome: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  telegramAndroid: "Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Telegram-Android/11.5.3 (Samsung SM-S918B; Android 14; SDK 34; HIGH)",
  vkAndroid: "Mozilla/5.0 (Linux; Android 13; M2101K6G; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 VKAndroidApp/8.105-21436",
  vkIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 vkclient/1.0",
  instagram: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 340.0.2.18.106 (iPhone15,2; iOS 17_5; ru_RU; ru)",
  facebook: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/470.0.0.40.98;FBBV/123]",
  googleApp: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/343.0.695551749 Mobile/15E148 Safari/604.1",
  androidWebView: "Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36",
  yandexApp: "Mozilla/5.0 (Linux; Android 14; 23078PND5G Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 YaApp_Android/24.112 YaSearchBrowser/24.112 BroPP/1.0 SA/3 Mobile Safari/537.36",
};

function env(userAgent: string, overrides: Partial<PlatformEnv> = {}): PlatformEnv {
  return { userAgent, maxTouchPoints: 0, standalone: false, hasServiceWorker: true, hasPushManager: true, hasNotification: true, hasTelegramBridge: false, ...overrides };
}

describe("inAppBrowser", () => {
  it.each([
    [ua.telegramAndroid, "telegram"],
    [ua.vkAndroid, "vk"],
    [ua.vkIos, "vk"],
    [ua.instagram, "instagram"],
    [ua.facebook, "facebook"],
    [ua.googleApp, "google-app"],
    [ua.yandexApp, "yandex-app"],
    [ua.androidWebView, "android-webview"],
    [ua.iosSafari, null],
    [ua.androidChrome, null],
    [ua.desktopChrome, null],
  ])("%s", (userAgent, expected) => {
    expect(inAppBrowser(env(userAgent))).toBe(expected);
  });

  it("recognizes Telegram's in-app browser by its bridge object", () => {
    expect(inAppBrowser(env(ua.iosSafari, { hasTelegramBridge: true }))).toBe("telegram");
  });
});

describe("isIos", () => {
  it("detects iPhone and iPadOS with a desktop UA", () => {
    expect(isIos(env(ua.iosSafari))).toBe(true);
    expect(isIos(env(ua.ipados, { maxTouchPoints: 5 }))).toBe(true);
    expect(isIos(env(ua.ipados))).toBe(false);
    expect(isIos(env(ua.androidChrome))).toBe(false);
  });
});

describe("pushSupport", () => {
  it.each<[string, Partial<PlatformEnv>, string]>([
    [ua.androidChrome, {}, "supported"],
    [ua.desktopChrome, {}, "supported"],
    [ua.desktopChrome, { hasPushManager: false }, "unsupported"],
    [ua.iosSafari, { hasPushManager: false }, "needs-install"],
    [ua.iosSafari, { standalone: true }, "supported"],
    [ua.iosSafari, { standalone: true, hasPushManager: false }, "update-ios"],
    [ua.telegramAndroid, {}, "unsupported"],
    [ua.androidWebView, {}, "unsupported"],
  ])("%s %o → %s", (userAgent, overrides, expected) => {
    expect(pushSupport(env(userAgent, overrides))).toBe(expected);
  });
});

describe("Wallet platforms", () => {
  const macSafari = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15";

  it.each([
    [ua.androidChrome, true],
    [ua.telegramAndroid, true],
    [ua.iosSafari, false],
    [ua.desktopChrome, false],
  ])("isAndroid(%s) = %s", (userAgent, want) => {
    expect(isAndroid(env(userAgent))).toBe(want);
  });

  it.each([
    [env(ua.iosSafari), true],
    [env(ua.ipados, { maxTouchPoints: 5 }), true],
    [env(macSafari), true],
    [env(ua.androidChrome), false],
    [env(ua.desktopChrome), false],
  ])("isAppleWalletPlatform #%#", (platform, want) => {
    expect(isAppleWalletPlatform(platform)).toBe(want);
  });
});
