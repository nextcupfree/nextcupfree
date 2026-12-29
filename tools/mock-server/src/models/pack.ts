// Prepaid packs (docs/protocol.md «Абонементы», ADR-0023): limits, checks of a Pack type and texts.
import { invalid } from "../platform/errors.ts";
import type { S } from "../store/store.ts";

export const maxActiveTypes = 10;
export const maxActivePacks = 10;
export const maxPackPrice = 100_000_000;
export const undoWindowMs = 10 * 60 * 1000;
export const scanWindowMs = 15 * 60 * 1000;
export const maxGuestEntries = 50;

/** Checks the given fields of a Pack type and returns them as stored: the title trimmed, the price in kopecks. */
export function packTypeFields(input: S["PackTypePatch"]): { title?: string; units?: number; price?: number } {
  const title = input.title?.trim();
  if (title !== undefined && (title.length === 0 || [...title].length > 60)) throw invalid("title", "title must be 1-60 characters");
  if (input.units !== undefined && (input.units < 2 || input.units > 100)) throw invalid("units", "units must be 2-100");
  const price = input.price?.amount;
  if (price !== undefined && (price < 1 || price > maxPackPrice)) throw invalid("price.amount", `price.amount must be 1-${maxPackPrice}`);
  return {
    ...(title !== undefined ? { title } : {}),
    ...(input.units !== undefined ? { units: input.units } : {}),
    ...(price !== undefined ? { price } : {}),
  };
}

/** `ceil(price × left / units)` in kopecks. */
export function suggestedRefund(p: { price: number; left: number; units: number }): number {
  return Math.ceil((p.price * p.left) / p.units);
}

// kk, uz and de are machine translations.
const usedBody: Record<S["Locale"], (title: string, units: number, left: number) => string> = {
  ru: (t, n, left) => `${t}: −${n}, осталось ${left}`,
  en: (t, n, left) => `${t}: −${n}, ${left} left`,
  kk: (t, n, left) => `${t}: −${n}, қалғаны ${left}`,
  uz: (t, n, left) => `${t}: −${n}, qoldi ${left}`,
  de: (t, n, left) => `${t}: −${n}, noch ${left}`,
};

/** The Service notification `pack.used` in the Owner's language: the business name (as written) and what is left. */
export function packUsedTexts(locale: S["Locale"], business: string, pack: { title: string; left: number }, units: number): { title: string; body: string } {
  return { title: business, body: usedBody[locale](pack.title, units, pack.left) };
}
