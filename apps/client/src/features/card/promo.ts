// Promo banner and review link from `attrs.public` (owner-set, public data; docs/protocol.md, «Атрибуты карты гостя»).
// The admin writes the same keys with the same rules (apps/admin/src/features/business/guest-card.ts); apps do not share code yet.
import type { PublicBusiness } from "../../shared/types.ts";

const promoTextMax = 140;
const reviewSnoozeMs = 30 * 24 * 60 * 60 * 1000;

export type Promo = { text: string; url?: string };
export type ReviewPlace = "yandex" | "google" | "2gis" | "other";
export type ReviewLink = { url: string; place: ReviewPlace };

function publicAttr(business: PublicBusiness, name: string): unknown {
  return business.attrs?.public?.[name];
}

function httpsUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  try {
    return new URL(value).protocol === "https:" ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Today in the device's time zone as YYYY-MM-DD. */
export function localDate(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The banner while `promoText` is set and `promoUntil` (inclusive, local date) has not passed; invalid values are ignored. */
export function promoOf(business: PublicBusiness, today: string): Promo | undefined {
  const raw = publicAttr(business, "promoText");
  const text = typeof raw === "string" ? raw.trim() : "";
  if (text === "" || [...text].length > promoTextMax) return undefined;
  const until = publicAttr(business, "promoUntil");
  if (typeof until === "string" && /^\d{4}-\d{2}-\d{2}$/.test(until) && until < today) return undefined;
  const url = httpsUrl(publicAttr(business, "promoUrl"));
  return url ? { text, url } : { text };
}

/** Where the review link leads, by its host. */
export function reviewPlace(url: string): ReviewPlace {
  let labels: string[];
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host === "g.page" || host === "goo.gl" || host.endsWith(".goo.gl")) return "google";
    labels = host.split(".");
  } catch {
    return "other";
  }
  if (labels.includes("yandex")) return "yandex";
  if (labels.includes("google")) return "google";
  if (labels.includes("2gis")) return "2gis";
  return "other";
}

export function reviewLinkOf(business: PublicBusiness): ReviewLink | undefined {
  const url = httpsUrl(publicAttr(business, "reviewUrl"));
  return url ? { url, place: reviewPlace(url) } : undefined;
}

export function reviewKey(businessId: string): string {
  return `ncf.review.${businessId}`;
}

/** True for 30 days after the guest closed or used the review prompt of this business. */
export function reviewSnoozed(storage: Pick<Storage, "getItem">, businessId: string, now: number): boolean {
  try {
    const at = Number(storage.getItem(reviewKey(businessId)));
    return Number.isFinite(at) && at > 0 && now - at < reviewSnoozeMs;
  } catch {
    return false;
  }
}

export function snoozeReview(storage: Pick<Storage, "setItem">, businessId: string, now: number): void {
  try {
    storage.setItem(reviewKey(businessId), String(now));
  } catch {
    // Private mode: the prompt may come back next session.
  }
}
