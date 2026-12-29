// Personal offer rules that do not depend on state (docs/protocol.md «Персональные предложения», ADR-0020).
import { invalid } from "../platform/errors.ts";
import type { S } from "../store/store.ts";
import { intlTag, type Locale } from "./locale.ts";
import { localMidnight, localParts } from "./zoned-time.ts";

export type OfferTerms = S["WinBackOffer"];

const maxAmount = 1000;
const maxValidDays = 30;

/** An offer must fit the program: a counter of it, both numbers in range, the amount below the counter's cheapest reward. */
export function validateOffer(program: Pick<S["ProgramConfig"], "counters" | "rewards">, offer: OfferTerms, field: string): void {
  if (!(offer.counter in program.counters)) throw invalid(`${field}.counter`, `unknown counter ${offer.counter}`);
  if (!Number.isInteger(offer.amount) || offer.amount < 1 || offer.amount > maxAmount) {
    throw invalid(`${field}.amount`, `amount must be an integer from 1 to ${maxAmount}`);
  }
  const costs = program.rewards.filter((r) => r.counter === offer.counter).map((r) => r.cost);
  if (costs.length > 0 && offer.amount >= Math.min(...costs)) {
    throw invalid(`${field}.amount`, `amount must be less than the cheapest reward (${Math.min(...costs)})`);
  }
  if (!Number.isInteger(offer.validDays) || offer.validDays < 1 || offer.validDays > maxValidDays) {
    throw invalid(`${field}.validDays`, `validDays must be an integer from 1 to ${maxValidDays}`);
  }
}

/** The end of the local day `validDays` after `now`: an offer works before it. */
export function offerDeadline(now: number, timeZone: string, validDays: number): number {
  const { year, month, day } = localParts(now, timeZone);
  return localMidnight(year, month, day + validDays + 1, timeZone);
}

/** The line about the offer per locale: the amount and the last day (kk, uz and de are machine translations). */
const lines: Record<Locale, (amount: number, day: string) => string> = {
  ru: (n, d) => `Бонус +${n} к покупке. Последний день: ${d}.`,
  en: (n, d) => `Bonus +${n} with your purchase. Last day: ${d}.`,
  kk: (n, d) => `Сатып алуға +${n} бонус. Соңғы күні: ${d}.`,
  uz: (n, d) => `Xaridingizga +${n} bonus. Oxirgi kun: ${d}.`,
  de: (n, d) => `Bonus +${n} auf Ihren Einkauf. Letzter Tag: ${d}.`,
};

/** The notification body with the line about the offer; it names the day before the deadline. */
export function withOfferLine(locale: Locale, body: string, amount: number, expiresAt: number, timeZone: string): string {
  const day = new Intl.DateTimeFormat(intlTag[locale], { day: "numeric", month: "long", timeZone }).format(expiresAt - 1);
  return `${body}\n${lines[locale](amount, day)}`;
}
