// The guest's birthday (docs/protocol.md «День рождения»): the program with the bonus, the gift days
// and the consent text. The date is never logged.
import { defineMessages } from "@nextcupfree/ui";
import type { GuestCard, Program } from "../../shared/types.ts";

/**
 * Version of the birthday consent wording sent as `consent.textVersion`. The texts of a released
 * version must never change: new wording → new version.
 */
export const birthdayConsentVersion = "birthday-v1";

export const birthdayConsentMessages = defineMessages({
  ru: { "consent.birthday-v1": "Согласен на обработку дня и месяца рождения, чтобы получать подарок от «{business}»" },
  en: { "consent.birthday-v1": "I agree to the processing of my birthday (day and month) to get a gift from “{business}”" },
});

export const birthdayConsentKey = `consent.${birthdayConsentVersion}` as const;

export type MonthDay = { month: number; day: number };
type BirthdayProgram = Program & { birthday: NonNullable<Program["birthday"]> };

/** The first active program of the card with the birthday bonus (in the guest view only while the plan has it). */
export function birthdayProgramOf(card: GuestCard): BirthdayProgram | undefined {
  return card.programs.find((p): p is BirthdayProgram => p.active && p.birthday !== undefined);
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

/** «16 марта», «March 16». */
export function formatMonthDay(date: MonthDay, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "UTC" }).format(Date.UTC(2000, date.month - 1, date.day));
}

/** «с 9 по 23 марта», «с 30 декабря по 5 января»; English always names both months. */
export function formatGiftDays(w: { start: MonthDay; end: MonthDay }, locale: string): { from: string; to: string } {
  const to = formatMonthDay(w.end, locale);
  const from = locale === "ru" && w.start.month === w.end.month ? String(w.start.day) : formatMonthDay(w.start, locale);
  return { from, to };
}
