// The frames play an Android phone and a Register, whatever browser the visitor has: an iPhone tab or
// Telegram's browser would otherwise show install steps or nothing instead of the notifications.
// Only the frame's own window changes, and no real permission is ever asked for.

const androidChrome = "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Mobile Safari/537.36";

const subscriptionJson: PushSubscriptionJSON = {
  endpoint: "https://push.invalid/demo",
  expirationTime: null,
  keys: { p256dh: "BLG7nV0uOvhfr75w2hFw13izuNC3srANwJCe51t15VC6Um76VXkt1QFOJ23jz8wf5FJiA-ozKBLqF6joPSqaG8Q", auth: "Wq69AuCjee4u1q7fjNLBdQ" },
};

function set(target: object, name: string, value: unknown): void {
  Object.defineProperty(target, name, { configurable: true, value });
}

/** No camera and no passkeys: both would open a real system dialog. */
function hideSystemDialogs(win: Window & typeof globalThis): void {
  set(win.navigator, "mediaDevices", undefined);
  Reflect.deleteProperty(win, "PublicKeyCredential");
}

/** The apps remember things in `localStorage`; here it lasts as long as the frame. */
function keepStorageInMemory(win: Window & typeof globalThis): void {
  const items = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return items.size;
    },
    key: (index) => [...items.keys()][index] ?? null,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, String(value)),
    removeItem: (key) => void items.delete(key),
    clear: () => items.clear(),
  };
  set(win, "localStorage", storage);
}

export function playRegister(win: Window & typeof globalThis = window): void {
  hideSystemDialogs(win);
  keepStorageInMemory(win);
}

export function playAndroidPhone(win: Window & typeof globalThis = window): void {
  hideSystemDialogs(win);
  keepStorageInMemory(win);
  set(win.navigator, "userAgent", androidChrome);
  Reflect.deleteProperty(win, "TelegramWebviewProxy");

  let permission: NotificationPermission = "default";
  let subscription: Pick<PushSubscription, "toJSON"> | null = null;
  set(
    win,
    "Notification",
    class {
      static get permission() {
        return permission;
      }
      static requestPermission(): Promise<NotificationPermission> {
        permission = "granted";
        return Promise.resolve(permission);
      }
    },
  );
  const pushManager = {
    getSubscription: () => Promise.resolve(subscription),
    subscribe: () => Promise.resolve((subscription = { toJSON: () => subscriptionJson })),
  };
  set(win, "PushManager", class {});
  set(win.navigator, "serviceWorker", { ready: Promise.resolve({ pushManager }), getRegistration: () => Promise.resolve({ pushManager }) });
}
