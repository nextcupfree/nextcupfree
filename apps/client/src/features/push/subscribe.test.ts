import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeServer } from "../../test-utils.tsx";
import { enablePush, PushSetupError } from "./subscribe.ts";

const subscriptionJson = { endpoint: "https://push.example/sub", expirationTime: null, keys: { p256dh: "P", auth: "A" } };
const vapidPublicKey = "BAAA";

function installPush({ permission = "default" as NotificationPermission, grant = "granted" as NotificationPermission, existing = false, subscribe = true, serviceWorker = true } = {}) {
  const state = { permission };
  vi.stubGlobal("Notification", {
    get permission() {
      return state.permission;
    },
    requestPermission: vi.fn(async () => (state.permission = grant)),
  });
  const subscription = { toJSON: () => subscriptionJson };
  const pushManager = {
    getSubscription: vi.fn(async () => (existing ? subscription : null)),
    subscribe: vi.fn(async () => {
      if (!subscribe) throw new DOMException("push service error", "AbortError");
      return subscription;
    }),
  };
  if (serviceWorker) Object.defineProperty(navigator, "serviceWorker", { value: { ready: Promise.resolve({ pushManager }) }, configurable: true });
  return { pushManager };
}

function server() {
  return fakeServer({ "POST /guest/push-subscriptions": () => ({ body: { cards: [] } }) });
}

async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof PushSetupError) return error.kind;
    throw error;
  }
  throw new Error("expected a PushSetupError");
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete (navigator as { serviceWorker?: unknown }).serviceWorker;
});

describe("enablePush", () => {
  it("subscribes with the VAPID key and sends the versioned Marketing consent", async () => {
    const { pushManager } = installPush();
    const s = server();
    await enablePush(s.client, { businessId: "bus_1", vapidPublicKey });
    expect(pushManager.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }));
    expect(s.find("POST /guest/push-subscriptions")[0]?.body).toEqual({ subscription: subscriptionJson, consent: { businessId: "bus_1", textVersion: "marketing-v1" } });
  });

  it("renews only the subscription for a guest who already agreed", async () => {
    installPush({ permission: "granted", existing: true });
    const s = server();
    await enablePush(s.client, { businessId: "bus_1", vapidPublicKey, withConsent: false });
    expect(s.find("POST /guest/push-subscriptions")[0]?.body).toEqual({ subscription: subscriptionJson });
  });

  it.each([
    ["no-key", () => installPush(), undefined],
    ["denied", () => installPush({ grant: "denied" }), vapidPublicKey],
    ["dismissed", () => installPush({ grant: "default" }), vapidPublicKey],
    ["no-service-worker", () => installPush({ serviceWorker: false }), vapidPublicKey],
    ["subscribe-failed", () => installPush({ subscribe: false }), vapidPublicKey],
  ] as const)("fails with %s and sends nothing", async (kind, setup, key) => {
    setup();
    const s = server();
    expect(await failure(enablePush(s.client, { businessId: "bus_1", vapidPublicKey: key }))).toBe(kind);
    expect(s.find("POST /guest/push-subscriptions")).toHaveLength(0);
  });
});
