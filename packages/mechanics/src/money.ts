import type { Locale } from "@nextcupfree/ui";

/**
 * Kopecks (`receiptAmount`) → «499,90 ₽» / «500 ₽» / «1.234,50 ₽»: the number in the
 * UI language's format (decimal and group separators), kopecks only when there are
 * some, then the ruble sign. The currency is always RUB; the sign stays after the
 * number in every language, as in the texts the server writes.
 */
export function formatRubles(kopecks: number, locale: Locale): string {
  const fraction = kopecks % 100 === 0 ? 0 : 2;
  const number = new Intl.NumberFormat(locale, { minimumFractionDigits: fraction, maximumFractionDigits: fraction }).format(kopecks / 100);
  return `${number} ₽`;
}
