import { expect, it } from "vitest";
import { playAndroidPhone } from "./device.ts";

it("makes push work in a frame of an iPhone or of Telegram, without a real permission", async () => {
  Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Telegram" });
  Object.assign(window, { TelegramWebviewProxy: {} });

  playAndroidPhone();

  expect(navigator.userAgent).toMatch(/Android/);
  expect(navigator.userAgent).not.toMatch(/iPhone|Telegram/);
  expect("TelegramWebviewProxy" in window).toBe(false);
  expect("PushManager" in window).toBe(true);
  expect(Notification.permission).toBe("default");
  expect(await Notification.requestPermission()).toBe("granted");
  const { pushManager } = await navigator.serviceWorker.ready;
  expect(await pushManager.getSubscription()).toBeNull();
  const created = await pushManager.subscribe();
  expect(created.toJSON().keys).toHaveProperty("p256dh");
  expect(await pushManager.getSubscription()).toBe(created);
  expect(navigator.mediaDevices).toBeUndefined();
});
