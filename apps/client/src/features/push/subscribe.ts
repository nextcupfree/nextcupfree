// Turning on Web Push for a Business: permission → subscription → Marketing consent on the server.
import type { Client } from "@nextcupfree/sdk";
import { base64UrlToUint8Array, subscriptionInput } from "../../shared/push-subscription.ts";
import { marketingConsentVersion } from "./consent.ts";

export type PushSetupFailure = "denied" | "dismissed" | "no-service-worker" | "no-key" | "subscribe-failed";

export class PushSetupError extends Error {
  constructor(readonly kind: PushSetupFailure) {
    super(kind);
    this.name = "PushSetupError";
  }
}

const serviceWorkerTimeoutMs = 10_000;

async function readyRegistration(): Promise<ServiceWorkerRegistration> {
  if (!("serviceWorker" in navigator)) throw new PushSetupError("no-service-worker");
  const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new PushSetupError("no-service-worker")), serviceWorkerTimeoutMs));
  return Promise.race([navigator.serviceWorker.ready, timeout]);
}

/** Current subscription of this Device, or a new one for the server's VAPID key. */
export async function ensurePushSubscription(registration: ServiceWorkerRegistration, vapidPublicKey: string): Promise<PushSubscription> {
  const existing = await registration.pushManager.getSubscription();
  if (existing) return existing;
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToUint8Array(vapidPublicKey) });
}

async function askPermission(): Promise<void> {
  if (Notification.permission === "granted") return;
  const result = await Notification.requestPermission();
  if (result === "granted") return;
  throw new PushSetupError(result === "denied" ? "denied" : "dismissed");
}

/**
 * Must be called from a click handler (iOS requires a direct user gesture for the permission prompt).
 * Returns the guest's cards with the new consent and push-ready state.
 */
export async function enablePush(sdk: Client, input: { businessId: string; vapidPublicKey: string | undefined; withConsent?: boolean }) {
  if (!input.vapidPublicKey) throw new PushSetupError("no-key");
  await askPermission();
  const registration = await readyRegistration();
  let subscription: PushSubscription;
  try {
    subscription = await ensurePushSubscription(registration, input.vapidPublicKey);
  } catch {
    throw new PushSetupError("subscribe-failed");
  }
  const body = subscriptionInput(subscription.toJSON());
  if (!body) throw new PushSetupError("subscribe-failed");
  // A guest who already agreed only renews the subscription; consent is recorded once per wording version.
  if (input.withConsent === false) return sdk.guest.subscribePush({ subscription: body });
  return sdk.guest.subscribePush({ subscription: body, consent: { businessId: input.businessId, textVersion: marketingConsentVersion } });
}

/** Re-sends this Device's subscription without consent (keeps the server in sync; WebKit has no `pushsubscriptionchange`). */
export async function resyncPushSubscription(sdk: Client): Promise<boolean> {
  if (!("serviceWorker" in navigator) || typeof Notification === "undefined" || Notification.permission !== "granted") return false;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  const body = subscription ? subscriptionInput(subscription.toJSON()) : null;
  if (!body) return false;
  await sdk.guest.subscribePush({ subscription: body });
  return true;
}
