// Rubles typed by the Cashier ↔ kopecks of the protocol (`receiptAmount`).
import type { Locale } from "@nextcupfree/ui";

export { formatRubles } from "@nextcupfree/mechanics";

/** The protocol's largest `receiptAmount`: 1 000 000 ₽. */
export const maxReceiptAmount = 100_000_000;

/** «499,90», «499.9», «1 234» → kopecks; `undefined` unless it is a sum of 0,01…1 000 000 ₽ with at most two decimals. */
export function parseRubles(text: string): number | undefined {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(text.replace(/\s/g, ""));
  if (!match) return undefined;
  const kopecks = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return kopecks >= 1 && kopecks <= maxReceiptAmount ? kopecks : undefined;
}

/** The decimal separator of the UI language: «,» in ru, kk, uz and de, «.» in en. */
function decimalSeparator(locale: Locale): string {
  return new Intl.NumberFormat(locale).formatToParts(1.5).find((part) => part.type === "decimal")?.value ?? ".";
}

/** Kopecks → the text for a rubles field: «560», «499,9» (decimal comma) or «499.9» (English). `parseRubles` reads it back. */
export function rublesInput(kopecks: number, locale: Locale): string {
  const rubles = Math.floor(kopecks / 100);
  const rest = kopecks % 100;
  if (rest === 0) return String(rubles);
  return `${rubles}${decimalSeparator(locale)}${String(rest).padStart(2, "0").replace(/0$/, "")}`;
}
