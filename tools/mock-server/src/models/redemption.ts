// Redemption lifecycle: pending (5 minutes) → confirmed | cancelled | expired (ADR-0002).
import type { RedemptionRec } from "../store/store.ts";
import { intlTag, type Locale } from "./locale.ts";

export const redemptionTtlMs = 5 * 60 * 1000;

/** A pending redemption whose time is up. */
export function isDue(r: RedemptionRec, now: number): boolean {
  return r.status === "pending" && now >= r.expiresAt;
}

const confirmTitle: Record<Locale, string> = {
  ru: "Подтвердите списание",
  en: "Confirm the redemption",
  kk: "Есептен шығаруды растаңыз",
  uz: "Hisobdan chiqarishni tasdiqlang",
  de: "Einlösung bestätigen",
};

const discountBody: Record<Locale, (cost: number, receipt: string) => string> = {
  ru: (c, r) => `Скидка ${c} ₽ баллами на чек ${r} ₽`,
  en: (c, r) => `Discount of ${c} ₽ in points on a ${r} ₽ receipt`,
  kk: (c, r) => `${r} ₽ чекке ұпаймен ${c} ₽ жеңілдік`,
  uz: (c, r) => `${r} ₽ lik chekka ballar bilan ${c} ₽ chegirma`,
  de: (c, r) => `Rabatt von ${c} ₽ mit Punkten auf einen Bon über ${r} ₽`,
};

/** Rubles of a kopeck amount in a locale: "800", "500,99" or "500.99" (no grouping). */
export function rubles(locale: Locale, kopecks: number): string {
  const whole = kopecks % 100 === 0;
  return new Intl.NumberFormat(intlTag[locale], { useGrouping: false, minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 }).format(kopecks / 100);
}

/** What `redemption.confirm` asks, in the Owner's language: the Reward's title (as written) or the discount on the receipt. */
export function confirmTexts(
  locale: Locale,
  r: { kind: "reward"; rewardTitle: string } | { kind: "discount"; cost: number; receiptAmount: number },
): { title: string; body: string } {
  const body = r.kind === "reward" ? r.rewardTitle : discountBody[locale](r.cost, rubles(locale, r.receiptAmount));
  return { title: confirmTitle[locale], body };
}
