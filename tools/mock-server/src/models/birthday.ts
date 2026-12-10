// Birthday (docs/protocol.md «День рождения», ADR-0013): config checks, the guest's date, the yearly
// change limit, the birthday window, the bonus status and the bonus of an accrual.
import { Failure, invalid as invalidField } from "../platform/errors.ts";
import type { S } from "../store/store.ts";
import type { Locale } from "./locale.ts";
import { localMidnight, localParts } from "./zoned-time.ts";

const dayMs = 86_400_000;
/** The date must be set this long before the window starts for the bonus. */
export const earlyMs = 30 * dayMs;
/** The date may change once in this period. */
export const changeMs = 365 * dayMs;

export type BirthdayDate = { month: number; day: number };
export type BirthdayStatus = "available" | "given" | "early";

type Config = { counters: Record<string, unknown>; birthday?: S["BirthdayConfig"] | undefined };

/** Exactly one of `amount` (with a counter of the program) or `percent` (without a counter). */
export function validateBirthday(config: Config, prefix = ""): void {
  const b = config.birthday;
  if (!b) return;
  const invalid = (field: string, message: string) => invalidField(`${prefix}birthday.${field}`, message);
  if ((b.amount === undefined) === (b.percent === undefined)) throw invalid("amount", "give exactly one of amount and percent");
  if (b.amount !== undefined && (b.counter === undefined || !(b.counter in config.counters))) {
    throw invalid("counter", "a fixed bonus needs a counter of the program");
  }
  if (b.percent !== undefined && b.counter !== undefined) throw invalid("counter", "a percent bonus goes to the accrual's counter");
}

const isLeap = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
const daysIn = (month: number, year: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** A real day and month; 29 February is allowed. */
export function checkBirthdayDate(month: number, day: number): void {
  if (!Number.isInteger(month) || month < 1 || month > 12) throw invalidField("month", "month must be 1–12");
  if (!Number.isInteger(day) || day < 1 || day > daysIn(month, 2000)) throw invalidField("day", `month ${month} has no day ${day}`);
}

/** The birthday in a year: 29 February is 28 February in a non-leap year. */
export function occurrence(year: number, month: number, day: number): { year: number; month: number; day: number } {
  if (month === 2 && day === 29 && !isLeap(year)) return { year, month, day: 28 };
  return { year, month, day };
}

/**
 * The birthday window around `now` in a time zone: from local midnight `windowDays` days before the
 * birthday (of the previous, this or the next year) to local midnight after `windowDays` days after it.
 */
export function birthdayWindow(date: BirthdayDate, windowDays: number, now: number, timeZone: string): { start: number; end: number } | undefined {
  const local = localParts(now, timeZone);
  const today = Date.UTC(local.year, local.month - 1, local.day);
  for (const year of [local.year - 1, local.year, local.year + 1]) {
    const o = occurrence(year, date.month, date.day);
    const at = Date.UTC(o.year, o.month - 1, o.day);
    if (Math.abs(today - at) > windowDays * dayMs) continue;
    return {
      start: localMidnight(o.year, o.month, o.day - windowDays, timeZone),
      end: localMidnight(o.year, o.month, o.day + windowDays + 1, timeZone),
    };
  }
  return undefined;
}

/** Status inside a window: `early` when set less than 30 days before it, `given` once the bonus is written. */
export function birthdayStatus(s: { setAt: number; windowStart: number; given: boolean }): BirthdayStatus {
  if (s.setAt > s.windowStart - earlyMs) return "early";
  return s.given ? "given" : "available";
}

/**
 * Whether a new date may be stored: `set` (none before), `unchanged` (the same date), `changed`;
 * another date within 365 days of the last change (kept after a deletion) is LIMIT_EXCEEDED.
 */
export function changeBirthday(s: { current?: BirthdayDate | undefined; setAt?: number | undefined; next: BirthdayDate; now: number }): "set" | "unchanged" | "changed" {
  if (s.current && s.current.month === s.next.month && s.current.day === s.next.day) return "unchanged";
  if (s.setAt !== undefined && s.now < s.setAt + changeMs) {
    const retryAfterSeconds = Math.max(1, Math.ceil((s.setAt + changeMs - s.now) / 1000));
    throw new Failure("LIMIT_EXCEEDED", "the birthday may change once a year", { limit: "birthday", retryAfterSeconds });
  }
  return s.current ? "changed" : "set";
}

/** The bonus of an accrual: the fixed `amount` on `counter`, or `percent` of the accrual on its counter. */
export function birthdayBonusAmount(config: S["BirthdayConfig"], accrual: { amount: number; counter: string }): { counter: string; amount: number } {
  if (config.amount !== undefined && config.counter !== undefined) return { counter: config.counter, amount: config.amount };
  return { counter: accrual.counter, amount: Math.floor((accrual.amount * (config.percent ?? 0)) / 100) };
}

/** The program whose greeting window starts first (largest `windowDays`) among those with the greeting on. */
export function earliestGreeting<P extends { birthday?: S["BirthdayConfig"] | undefined }>(programs: readonly P[]): P | undefined {
  let best: P | undefined;
  for (const p of programs) {
    if (!p.birthday || p.birthday.greeting === false) continue;
    if (!best || p.birthday.windowDays > (best.birthday?.windowDays ?? -1)) best = p;
  }
  return best;
}

const greetings: Record<Locale, (business: string, gift: string, percent: boolean) => { title: string; body: string }> = {
  ru: (b, g, p) => ({ title: `${b}: с днём рождения!`, body: `Приходите за подарком: ${g}${p ? " к покупке" : ""}.` }),
  en: (b, g, p) => ({ title: `${b}: happy birthday!`, body: `Drop by for your gift: ${g}${p ? " on your purchase" : ""}.` }),
  kk: (b, g, p) => ({ title: `${b}: туған күніңізбен!`, body: `Сыйлығыңызға келіңіз: ${g}${p ? " сатып алуға" : ""}.` }),
  uz: (b, g, p) => ({ title: `${b}: tugʻilgan kuningiz bilan!`, body: `Sovgʻangiz uchun keling: ${g}${p ? " xaridingizga" : ""}.` }),
  de: (b, g, p) => ({ title: `${b}: alles Gute zum Geburtstag!`, body: `Kommen Sie vorbei und holen Sie Ihr Geschenk ab: ${g}${p ? " auf Ihren Einkauf" : ""}.` }),
};

/** Title and body of the birthday greeting in the Owner's language: the bonus as `+N` units or `+N %` of the purchase. */
export function greetingTexts(locale: Locale, business: string, config: S["BirthdayConfig"]): { title: string; body: string } {
  const gift = config.amount !== undefined ? `+${config.amount}` : `+${config.percent ?? 0} %`;
  return greetings[locale](business, gift, config.percent !== undefined);
}
