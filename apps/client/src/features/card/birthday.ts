// The guest's birthday (docs/protocol.md «День рождения»): the program with the bonus, the gift days
// and the consent text. The date is never logged.
import { formatUnits } from "@nextcupfree/mechanics";
import { defineMessages, type Locale } from "@nextcupfree/ui";
import type { GuestCard, Program } from "../../shared/types.ts";
import type { CardT } from "./messages.ts";

/**
 * Version of the birthday consent wording sent as `consent.textVersion`. The texts of a released
 * version must never change: new wording → new version.
 */
export const birthdayConsentVersion = "birthday-v1";

export const birthdayConsentMessages = defineMessages({
  ru: { "consent.birthday-v1": "Согласен на обработку дня и месяца рождения, чтобы получать подарок от «{business}»" },
  en: { "consent.birthday-v1": "I agree to the processing of my birthday (day and month) to get a gift from “{business}”" },
  kk: { "consent.birthday-v1": "«{business}» мекемесінен сыйлық алу үшін туған күнім мен айымды өңдеуге келісемін" },
  uz: { "consent.birthday-v1": "“{business}” muassasasidan sovgʻa olish uchun tugʻilgan kunim va oyimni qayta ishlashga roziman" },
  de: { "consent.birthday-v1": "Ich willige in die Verarbeitung meines Geburtstags (Tag und Monat) ein, um ein Geschenk von „{business}“ zu erhalten" },
});

export const birthdayConsentKey = `consent.${birthdayConsentVersion}` as const;

export type MonthDay = { month: number; day: number };
export type BirthdayProgram = Program & { birthday: NonNullable<Program["birthday"]> };

/** The first active program of the card with a birthday gift (in the guest view only while the plan has it). */
export function birthdayProgramOf(card: GuestCard): BirthdayProgram | undefined {
  return card.programs.find((p): p is BirthdayProgram => p.active && p.birthday !== undefined);
}

/** «Укажите день рождения — …» with the gift of the program: an accrual, a discount, or a gift told by the Owner's text. */
export function birthdayInvite(t: CardT, locale: Locale, program: BirthdayProgram): string {
  const b = program.birthday;
  if (b.amount !== undefined) return t("birthday.invite", { gift: t("birthday.giftUnits", { units: formatUnits(locale, program, b.amount) }) });
  if (b.percent !== undefined) return t("birthday.invite", { gift: t("birthday.giftPercent", { percent: b.percent }) });
  if (b.discountPercent !== undefined) return t("birthday.inviteDiscount", { percent: b.discountPercent });
  return t("birthday.inviteText");
}

/** The message of a status on the gift days: an accrual comes with the purchase, a discount is applied by the Cashier. */
export function birthdayStatusKey(b: BirthdayProgram["birthday"], status: "available" | "given" | "early") {
  if (status !== "available" || b.amount !== undefined || b.percent !== undefined) return `birthday.status.${status}` as const;
  return b.discountPercent === undefined ? "birthday.status.text" : "birthday.status.discount";
}

/** Days of a month for the date picker: February has 29 (the gift comes on 28 February in other years). */
export function daysInMonth(month: number): number {
  return new Date(Date.UTC(2000, month, 0)).getUTCDate();
}

const isLeap = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
const dayMs = 86_400_000;

/** The gift days of the coming birthday (this year's while its window is still open), in local dates. */
export function giftWindow(date: MonthDay, windowDays: number, today: Date): { start: MonthDay; end: MonthDay } {
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  for (const year of [today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1]) {
    const day = date.month === 2 && date.day === 29 && !isLeap(year) ? 28 : date.day;
    const at = Date.UTC(year, date.month - 1, day);
    if (at + windowDays * dayMs < todayUtc) continue;
    const start = new Date(at - windowDays * dayMs);
    const end = new Date(at + windowDays * dayMs);
    return { start: { month: start.getUTCMonth() + 1, day: start.getUTCDate() }, end: { month: end.getUTCMonth() + 1, day: end.getUTCDate() } };
  }
  return { start: date, end: date };
}

const monthDayFormats = new Map<string, Intl.DateTimeFormat>();

function monthDayFormat(locale: string): Intl.DateTimeFormat {
  let format = monthDayFormats.get(locale);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "UTC" });
    monthDayFormats.set(locale, format);
  }
  return format;
}

/**
 * Month names of the languages Chrome has no date names for: its `Intl` writes «M03 16» there.
 * The nominative is the same word with a capital letter.
 */
const ownMonths: Record<string, readonly string[]> = {
  kk: ["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"],
  uz: ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"],
};

/** Between the day and the month: «16 наурыз», «16-mart». */
const dayMonth = (day: string | number, month: string, locale: string) => `${day}${locale === "uz" ? "-" : " "}${month}`;

/** «март», «March»: an option of the month list. */
export function formatMonth(month: number, locale: string): string {
  const own = ownMonths[locale]?.[month - 1];
  if (own) return own.charAt(0).toUpperCase() + own.slice(1);
  return new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(Date.UTC(2000, month - 1, 1));
}

/** «10 января 2028 г.», in the local time of the device. */
export function formatFullDate(at: Date, locale: string): string {
  const own = ownMonths[locale]?.[at.getMonth()];
  if (!own) return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" }).format(at);
  const date = dayMonth(at.getDate(), own, locale);
  return locale === "uz" ? `${date}, ${at.getFullYear()}` : `${at.getFullYear()} ж. ${date}`;
}

/** «16 марта», «March 16». */
export function formatMonthDay(date: MonthDay, locale: string): string {
  const own = ownMonths[locale]?.[date.month - 1];
  if (own) return dayMonth(date.day, own, locale);
  return monthDayFormat(locale).format(Date.UTC(2000, date.month - 1, date.day));
}

/**
 * The gift days as one range in the locale's own style: «9–23 марта», «9.–23. März», «28 ақпан – 6 наурыз».
 * Across the new year the end falls in the next year; the range then names both days without a year.
 */
export function formatGiftRange(w: { start: MonthDay; end: MonthDay }, locale: string): string {
  const own = ownMonths[locale]?.[w.end.month - 1];
  if (own) {
    if (w.start.month !== w.end.month) return `${formatMonthDay(w.start, locale)} – ${formatMonthDay(w.end, locale)}`;
    return dayMonth(w.start.day === w.end.day ? w.end.day : `${w.start.day}–${w.end.day}`, own, locale);
  }
  const format = monthDayFormat(locale);
  const start = Date.UTC(2000, w.start.month - 1, w.start.day);
  const end = Date.UTC(2000, w.end.month - 1, w.end.day);
  if (end < start) return `${format.format(start)} – ${format.format(end)}`;
  return format.formatRange(start, end);
}
