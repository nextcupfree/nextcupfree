import { afterEach, expect, it } from "vitest";
import { playAndroidPhone, playRegister } from "./device.ts";

const ownStorage = Object.getOwnPropertyDescriptor(window, "localStorage");
afterEach(() => {
  if (ownStorage) Object.defineProperty(window, "localStorage", ownStorage);
  else Reflect.deleteProperty(window, "localStorage");
});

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

it.each([
  ["phone", playAndroidPhone],
  ["register", playRegister],
])("keeps what the app in the %s frame stores off the visitor's device", (_name, play) => {
  const real = window.localStorage;
  play();
  const { localStorage } = window;
  localStorage.setItem("ncf.a", "1");
  localStorage.setItem("ncf.b", "2");
  expect([localStorage.length, localStorage.key(0), localStorage.getItem("ncf.b")]).toEqual([2, "ncf.a", "2"]);
  localStorage.removeItem("ncf.a");
  expect(localStorage.getItem("ncf.a")).toBeNull();
  localStorage.clear();
  expect(localStorage.length).toBe(0);
  localStorage.setItem("ncf.a", "1");
  expect(real.length).toBe(0);
});
