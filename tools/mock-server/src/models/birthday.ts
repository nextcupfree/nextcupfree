// Birthday (docs/protocol.md «День рождения», ADR-0013, ADR-0017): config checks, the guest's date, the yearly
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

/** What the gift is: an accrual (`fixed`, `percent`), a discount the Cashier applies by hand, or only the Owner's text. */
export type BirthdayMode = "fixed" | "percent" | "discount" | "text";

export function birthdayMode(b: S["BirthdayConfig"]): BirthdayMode {
  if (b.amount !== undefined) return "fixed";
  if (b.percent !== undefined) return "percent";
  return b.discountPercent !== undefined ? "discount" : "text";
}

/** Whether the gift is an Operation; a discount and a text write nothing and stay available in the window. */
export const birthdayAccrues = (b: S["BirthdayConfig"]): boolean => b.amount !== undefined || b.percent !== undefined;

/** The block as it is stored: the text without spaces around it. */
export function storedBirthday(b: S["BirthdayConfig"]): S["BirthdayConfig"] {
  return b.text === undefined ? { ...b } : { ...b, text: b.text.trim() };
}

/** At most one of `amount`, `percent` and `discountPercent`, at least one of them or `text`; a counter only with `amount`. */
export function validateBirthday(config: Config, prefix = ""): void {
  const b = config.birthday;
  if (!b) return;
  const invalid = (field: string, message: string) => invalidField(`${prefix}birthday.${field}`, message);
  if (b.text !== undefined && b.text.trim() === "") throw invalid("text", "the text is blank");
  const gifts = [b.amount, b.percent, b.discountPercent].filter((v) => v !== undefined).length;
  if (gifts > 1) throw invalid("amount", "give at most one of amount, percent and discountPercent");
  if (gifts === 0 && b.text === undefined) throw invalid("amount", "give amount, percent, discountPercent or text");
  if (b.amount !== undefined && (b.counter === undefined || !(b.counter in config.counters))) {
    throw invalid("counter", "a fixed bonus needs a counter of the program");
  }
  if (b.amount === undefined && b.counter !== undefined) throw invalid("counter", "only a fixed bonus has a counter");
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

/** The bonus of an accrual: the fixed `amount` on `counter`, or `percent` of the accrual on its counter; 0 for a discount or a text. */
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

type GreetingTexts = { title: (business: string) => string; gift: (gift: string) => string; percent: (n: number) => string; discount: (n: number) => string };

const greetings: Record<Locale, GreetingTexts> = {
  ru: {
    title: (b) => `${b}: с днём рождения!`,
    gift: (g) => `Приходите за подарком: ${g}.`,
    percent: (n) => `+${n} % к покупке`,
    discount: (n) => `скидка ${n} % на покупку`,
  },
  en: {
    title: (b) => `${b}: happy birthday!`,
    gift: (g) => `Drop by for your gift: ${g}.`,
    percent: (n) => `+${n} % on your purchase`,
    discount: (n) => `${n} % off your purchase`,
  },
  kk: {
    title: (b) => `${b}: туған күніңізбен!`,
    gift: (g) => `Сыйлығыңызға келіңіз: ${g}.`,
    percent: (n) => `+${n} % сатып алуға`,
    discount: (n) => `сатып алуға ${n} % жеңілдік`,
  },
  uz: {
    title: (b) => `${b}: tugʻilgan kuningiz bilan!`,
    gift: (g) => `Sovgʻangiz uchun keling: ${g}.`,
    percent: (n) => `+${n} % xaridingizga`,
    discount: (n) => `xaridingizga ${n} % chegirma`,
  },
  de: {
    title: (b) => `${b}: alles Gute zum Geburtstag!`,
    gift: (g) => `Kommen Sie vorbei und holen Sie Ihr Geschenk ab: ${g}.`,
    percent: (n) => `+${n} % auf Ihren Einkauf`,
    discount: (n) => `${n} % Rabatt auf Ihren Einkauf`,
  },
};

/** Title and body of the birthday greeting in the Owner's language: the gift, then the Owner's text. */
export function greetingTexts(locale: Locale, business: string, config: S["BirthdayConfig"]): { title: string; body: string } {
  const t = greetings[locale];
  let gift: string | undefined;
  if (config.amount !== undefined) gift = `+${config.amount}`;
  else if (config.percent !== undefined) gift = t.percent(config.percent);
  else if (config.discountPercent !== undefined) gift = t.discount(config.discountPercent);
  return { title: t.title(business), body: [gift === undefined ? undefined : t.gift(gift), config.text].filter(Boolean).join(" ") };
}
