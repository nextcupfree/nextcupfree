// Rubles typed by the Cashier ↔ kopecks of the protocol (`receiptAmount`).
import type { Locale } from "@nextcupfree/ui";

/** The protocol's largest `receiptAmount`: 1 000 000 ₽. */
export const maxReceiptAmount = 100_000_000;

/** «499,90», «499.9», «1 234» → kopecks; `undefined` unless it is a sum of 0,01…1 000 000 ₽ with at most two decimals. */
export function parseRubles(text: string): number | undefined {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(text.replace(/\s/g, ""));
  if (!match) return undefined;
  const kopecks = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return kopecks >= 1 && kopecks <= maxReceiptAmount ? kopecks : undefined;
}

/** Kopecks → «499,90 ₽» / «500 ₽» in the UI language. */
export function formatRubles(kopecks: number, locale: Locale): string {
  const fraction = kopecks % 100 === 0 ? 0 : 2;
  const number = new Intl.NumberFormat(locale, { minimumFractionDigits: fraction, maximumFractionDigits: fraction }).format(kopecks / 100);
  return `${number} ₽`;
}

/** Kopecks → the text for a rubles field: «560», «499,9» (Russian comma) or «499.9». */
export function rublesInput(kopecks: number, locale: Locale): string {
  const rubles = Math.floor(kopecks / 100);
  const rest = kopecks % 100;
  if (rest === 0) return String(rubles);
  return `${rubles}${locale === "ru" ? "," : "."}${String(rest).padStart(2, "0").replace(/0$/, "")}`;
}
