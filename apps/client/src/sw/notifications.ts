// Pure helpers of the service worker: notification options and click routing.
import type { NotificationPayload } from "../shared/types.ts";

export const appIcon = "/icons/icon-192.png";

function isPayload(value: unknown): value is NotificationPayload {
  if (typeof value !== "object" || value === null) return false;
  const p = value as Record<string, unknown>;
  return (p["kind"] === "redemption.confirm" || p["kind"] === "broadcast") && typeof p["title"] === "string" && typeof p["body"] === "string";
}

export type ShownNotification = { title: string; options: NotificationOptions };

/** Every push must show a notification; a malformed payload gets a generic one without routing data. */
export function notificationFor(data: unknown, fallbackTitle = "nextcupfree"): ShownNotification {
  if (!isPayload(data)) return { title: fallbackTitle, options: { icon: appIcon } };
  const options: NotificationOptions = { body: data.body, icon: appIcon, data };
  if (data.kind === "redemption.confirm") {
    // Keep it on screen until tapped: the tap is the Redemption confirmation (ADR-0002).
    options.requireInteraction = true;
    if (data.redemptionId) options.tag = `redemption-${data.redemptionId}`;
  }
  if (data.imageUrl) Object.assign(options, { image: data.imageUrl });
  return { title: data.title, options };
}

/** Where a notification tap leads. Only same-origin paths or https links; anything else opens the app. */
export function clickUrl(data: unknown, origin: string): string {
  if (!isPayload(data)) return "/";
  if (data.kind === "redemption.confirm") {
    if (!data.redemptionId) return "/";
    const path = `/redemptions/${encodeURIComponent(data.redemptionId)}`;
    return data.confirmToken ? `${path}?confirmToken=${encodeURIComponent(data.confirmToken)}` : path;
  }
  // A Broadcast without a usable link opens the card of its business.
  const fallback = data.businessId ? `/cards/${encodeURIComponent(data.businessId)}` : "/";
  if (!data.url) return fallback;
  try {
    const url = new URL(data.url, origin);
    if (url.origin === origin) return url.pathname + url.search + url.hash;
    return url.protocol === "https:" ? url.href : fallback;
  } catch {
    return fallback;
  }
}
