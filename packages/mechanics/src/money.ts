import type { Locale } from "@nextcupfree/ui";

/** Kopecks (`receiptAmount`) → «499,90 ₽» / «500 ₽» in the UI language. */
export function formatRubles(kopecks: number, locale: Locale): string {
  const fraction = kopecks % 100 === 0 ? 0 : 2;
  const number = new Intl.NumberFormat(locale, { minimumFractionDigits: fraction, maximumFractionDigits: fraction }).format(kopecks / 100);
  return `${number} ₽`;
}
