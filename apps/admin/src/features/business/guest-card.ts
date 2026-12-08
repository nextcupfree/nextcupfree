// Guest card settings in the business `public` attrs (docs/protocol.md, «Атрибуты карты гостя»).
// The guest app reads the same keys with the same rules (apps/client/src/features/card/promo.ts); apps do not share code yet.
import type { Business } from "../../shared/types.ts";

export const promoTextMax = 140;
export const guestCardKeys = ["promoText", "promoUrl", "promoUntil", "reviewUrl"] as const;
export type GuestCardKey = (typeof guestCardKeys)[number];
export type GuestCardValues = Record<GuestCardKey, string>;
export type GuestCardProblem = "tooLong" | "https" | "date" | "past";

/** The four keys as form values ("" when absent or not a string). */
export function readGuestCard(attrs: Business["attrs"]): GuestCardValues {
  const pub = attrs?.public ?? {};
  const read = (key: GuestCardKey) => (typeof pub[key] === "string" ? (pub[key] as string) : "");
  return { promoText: read("promoText"), promoUrl: read("promoUrl"), promoUntil: read("promoUntil"), reviewUrl: read("reviewUrl") };
}

export function textLength(text: string): number {
  return [...text].length;
}

function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

/** Today in the browser's time zone as YYYY-MM-DD. */
export function localDate(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Problems of the trimmed values; `today` is YYYY-MM-DD. */
export function validateGuestCard(values: GuestCardValues, today: string): Partial<Record<GuestCardKey, GuestCardProblem>> {
  const problems: Partial<Record<GuestCardKey, GuestCardProblem>> = {};
  const v = trimmed(values);
  if (textLength(v.promoText) > promoTextMax) problems.promoText = "tooLong";
  if (v.promoUrl && !isHttps(v.promoUrl)) problems.promoUrl = "https";
  if (v.reviewUrl && !isHttps(v.reviewUrl)) problems.reviewUrl = "https";
  if (v.promoUntil) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.promoUntil) || Number.isNaN(Date.parse(v.promoUntil))) problems.promoUntil = "date";
    else if (v.promoUntil < today) problems.promoUntil = "past";
  }
  return problems;
}

export function trimmed(values: GuestCardValues): GuestCardValues {
  return {
    promoText: values.promoText.trim(),
    promoUrl: values.promoUrl.trim(),
    promoUntil: values.promoUntil.trim(),
    reviewUrl: values.reviewUrl.trim(),
  };
}

/** Merge patch of the changed keys; an emptied key is `null` (removed). */
export function diffGuestCard(before: GuestCardValues, after: GuestCardValues): Partial<Record<GuestCardKey, string | null>> {
  const next = trimmed(after);
  const patch: Partial<Record<GuestCardKey, string | null>> = {};
  for (const key of guestCardKeys) {
    if (next[key] !== before[key]) patch[key] = next[key] === "" ? null : next[key];
  }
  return patch;
}
