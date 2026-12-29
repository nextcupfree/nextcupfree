// Pure helpers of the service worker: notification options and click routing.
import type { NotificationPayload } from "../shared/types.ts";

export const appIcon = "/icons/icon-192.png";

const kinds: readonly string[] = [
  "redemption.confirm",
  "broadcast",
  "reminder.almostThere",
  "reminder.rewardWaiting",
  "reminder.winBack",
  "reminder.expiring",
  "reminder.birthday",
  "referral.rewarded",
  "pack.used",
] satisfies NotificationPayload["kind"][];

function isPayload(value: unknown): value is NotificationPayload {
  if (typeof value !== "object" || value === null) return false;
  const p = value as Record<string, unknown>;
  return kinds.includes(p["kind"] as string) && typeof p["title"] === "string" && typeof p["body"] === "string";
}

const isReminder = (p: NotificationPayload) => p.kind.startsWith("reminder.");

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
  // Every write-off of a Prepaid pack stays on screen: the guest checks them (ADR-0023).
  // A newer Reminder of a business replaces an older one still on screen.
  if (isReminder(data) && data.businessId) options.tag = `reminder-${data.businessId}`;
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
  // A Survey invitation opens the card of its business with the survey.
  if (data.kind === "broadcast" && data.businessId && typeof data.surveyId === "string" && data.surveyId !== "") {
    return `/cards/${encodeURIComponent(data.businessId)}?survey=${encodeURIComponent(data.surveyId)}`;
  }
  // A Reminder, a referral bonus, or a Broadcast without a usable link, opens the card of its business.
  const fallback = data.businessId ? `/cards/${encodeURIComponent(data.businessId)}` : "/";
  if (!data.url || data.kind === "referral.rewarded") return fallback;
  try {
    const url = new URL(data.url, origin);
    if (url.origin === origin) return url.pathname + url.search + url.hash;
    return url.protocol === "https:" ? url.href : fallback;
  } catch {
    return fallback;
  }
}
