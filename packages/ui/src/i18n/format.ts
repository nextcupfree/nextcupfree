// Dates and numbers of the UI languages: the only place that may call `Intl` with a UI language
// (`scripts/check-intl.ts` refuses it elsewhere).
//
// Chrome has no data for Kazakh and Uzbek and does not say so (`resolvedOptions()` still answers «kk»):
// it writes «2026 M03 7», «Sat», «-5 min» and «12,345.6». So these two languages never reach `Intl`,
// in any browser: dates are put together from the names below in the CLDR patterns, numbers borrow
// the Russian format, which is the same.
import type { Locale } from "./locale.ts";

/** How a date is written. A closed list, because Kazakh and Uzbek have a pattern for each. */
export type DateStyle =
  /** «7 мар. 2026 г., 09:05» */
  | "dateTime"
  /** «07.03.2026, 09:05» */
  | "shortDateTime"
  /** «7 мар. 2026 г.» */
  | "date"
  /** «7 марта 2026 г.» */
  | "longDate"
  /** «7 марта» */
  | "dayMonth"
  /** «март 2026 г.» */
  | "monthYear";

export type NumberOptions = Pick<Intl.NumberFormatOptions, "style" | "currency" | "minimumFractionDigits" | "maximumFractionDigits" | "signDisplay">;

/** A day of any year; `month` is 1–12. */
export type MonthDay = { month: number; day: number };

type OwnLocale = "kk" | "uz";
type DateParts = Record<"year" | "month" | "day" | "hour" | "minute", string>;

type OwnDates = {
  months: readonly string[];
  shortMonths: readonly string[];
  /** Monday first. */
  weekdays: readonly string[];
  patterns: Record<DateStyle, (parts: DateParts, month: string, shortMonth: string) => string>;
  /** `day` may be a range: «9–23». */
  dayMonth: (day: string | number, month: string) => string;
  thisMinute: string;
  minutesAgo: (count: string) => string;
  inMinutes: (count: string) => string;
};

const two = (value: string) => value.padStart(2, "0");
const time = (p: DateParts) => `${two(p.hour)}:${two(p.minute)}`;

const own: Record<OwnLocale, OwnDates> = {
  kk: {
    months: ["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"],
    shortMonths: ["қаң.", "ақп.", "нау.", "сәу.", "мам.", "мау.", "шіл.", "там.", "қыр.", "қаз.", "қар.", "жел."],
    weekdays: ["дүйсенбі", "сейсенбі", "сәрсенбі", "бейсенбі", "жұма", "сенбі", "жексенбі"],
    patterns: {
      dateTime: (p, _, short) => `${p.year} ж. ${two(p.day)} ${short}, ${time(p)}`,
      shortDateTime: (p) => `${two(p.day)}.${two(p.month)}.${p.year.slice(-2)}, ${time(p)}`,
      date: (p, _, short) => `${p.year} ж. ${two(p.day)} ${short}`,
      longDate: (p, month) => `${p.year} ж. ${p.day} ${month}`,
      dayMonth: (p, month) => `${p.day} ${month}`,
      monthYear: (p, month) => `${p.year} ж. ${month}`,
    },
    dayMonth: (day, month) => `${day} ${month}`,
    thisMinute: "осы минут",
    minutesAgo: (count) => `${count} минут бұрын`,
    inMinutes: (count) => `${count} минуттан кейін`,
  },
  uz: {
    months: ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"],
    shortMonths: ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"],
    weekdays: ["dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba", "yakshanba"],
    patterns: {
      dateTime: (p, _, short) => `${p.day}-${short}, ${p.year}, ${time(p)}`,
      shortDateTime: (p) => `${two(p.day)}/${two(p.month)}/${p.year.slice(-2)}, ${time(p)}`,
      date: (p, _, short) => `${p.day}-${short}, ${p.year}`,
      longDate: (p, month) => `${p.day}-${month}, ${p.year}`,
      dayMonth: (p, month) => `${p.day}-${month}`,
      monthYear: (p, month) => `${month}, ${p.year}`,
    },
    dayMonth: (day, month) => `${day}-${month}`,
    thisMinute: "shu daqiqada",
    minutesAgo: (count) => `${count} daqiqa oldin`,
    inMinutes: (count) => `${count} daqiqadan keyin`,
  },
};

const isOwn = (locale: Locale): locale is OwnLocale => locale === "kk" || locale === "uz";

/** Creating an `Intl` object is slow and lists format many values: one object per language and options. */
function cached<F, O>(create: (locale: string, options: O) => F): (locale: string, options: O) => F {
  const formats = new Map<string, F>();
  return (locale, options) => {
    const key = `${locale} ${JSON.stringify(options)}`;
    let format = formats.get(key);
    if (!format) {
      format = create(locale, options);
      formats.set(key, format);
    }
    return format;
  };
}

const numberFormat = cached((locale, options: NumberOptions) => new Intl.NumberFormat(locale, options));
const dateFormat = cached((locale, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, options));
const relativeFormat = cached((locale, options: Intl.RelativeTimeFormatOptions) => new Intl.RelativeTimeFormat(locale, options));

const numberLocale = (locale: Locale): string => (isOwn(locale) ? "ru" : locale);

/** «12 345,6», «46 %»: a number in the format of the language. */
export function formatNumber(value: number, locale: Locale, options: NumberOptions = {}): string {
  const format = numberFormat(numberLocale(locale), options);
  if (!isOwn(locale) || options.style !== "percent") return format.format(value);
  // Russian puts a space before the percent sign, Kazakh and Uzbek do not.
  return format
    .formatToParts(value)
    .filter((part) => part.type !== "literal")
    .map((part) => part.value)
    .join("");
}

/** «,» or «.» */
export function decimalSeparator(locale: Locale): string {
  return (
    numberFormat(numberLocale(locale), {})
      .formatToParts(1.5)
      .find((part) => part.type === "decimal")?.value ?? "."
  );
}

const dateOptions: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  dateTime: { dateStyle: "medium", timeStyle: "short" },
  shortDateTime: { dateStyle: "short", timeStyle: "short" },
  date: { dateStyle: "medium" },
  longDate: { day: "numeric", month: "long", year: "numeric" },
  dayMonth: { day: "numeric", month: "long" },
  monthYear: { month: "long", year: "numeric" },
};

const partsOptions = {
  calendar: "gregory",
  numberingSystem: "latn",
  hourCycle: "h23",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
} as const satisfies Intl.DateTimeFormatOptions;

/** A date in the language's own order, in `timeZone` or the device's zone. Throws `RangeError` on an invalid date. */
export function formatDate(value: Date | string | number, locale: Locale, style: DateStyle = "dateTime", timeZone?: string): string {
  const at = value instanceof Date ? value : new Date(value);
  const zone = timeZone === undefined ? {} : { timeZone };
  if (!isOwn(locale)) return dateFormat(locale, { ...dateOptions[style], ...zone }).format(at);
  const numbers = dateFormat("en-US", { ...partsOptions, ...zone }).formatToParts(at);
  const parts = Object.fromEntries(numbers.map((part) => [part.type, part.value])) as DateParts;
  const { months, shortMonths, patterns } = own[locale];
  const month = Number(parts.month) - 1;
  return patterns[style](parts, months[month] ?? "", shortMonths[month] ?? "");
}

/** «понедельник»: 1 is Monday, 7 is Sunday. */
export function formatWeekday(isoWeekday: number, locale: Locale): string {
  if (isOwn(locale)) return own[locale].weekdays[isoWeekday - 1] ?? "";
  // 1 January 2024 was a Monday.
  return dateFormat(locale, { weekday: "long", timeZone: "UTC" }).format(Date.UTC(2024, 0, isoWeekday));
}

/** «5 минут назад» for -5, «в эту минуту» for 0, «через 2 минуты» for 2. */
export function formatRelativeMinutes(minutes: number, locale: Locale): string {
  if (!isOwn(locale)) return relativeFormat(locale, { numeric: "auto" }).format(minutes, "minute");
  const { thisMinute, minutesAgo, inMinutes } = own[locale];
  if (minutes === 0) return thisMinute;
  const count = formatNumber(Math.abs(minutes), locale);
  return minutes < 0 ? minutesAgo(count) : inMinutes(count);
}

const ofYear2000 = ({ month, day }: MonthDay) => Date.UTC(2000, month - 1, day);
const monthDayOptions: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", timeZone: "UTC" };

/** «март», «March»: an option of a month list. Kazakh and Uzbek use the same word with a capital letter. */
export function formatMonth(month: number, locale: Locale): string {
  if (!isOwn(locale)) return dateFormat(locale, { month: "long", timeZone: "UTC" }).format(ofYear2000({ month, day: 1 }));
  const name = own[locale].months[month - 1] ?? "";
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** «16 марта», «March 16». */
export function formatMonthDay(date: MonthDay, locale: Locale): string {
  if (!isOwn(locale)) return dateFormat(locale, monthDayOptions).format(ofYear2000(date));
  return own[locale].dayMonth(date.day, own[locale].months[date.month - 1] ?? "");
}

/**
 * A range of days in the language's own style: «9–23 марта», «9.–23. März», «28 ақпан – 6 наурыз».
 * Across the new year the end falls in the next year; the range then names both days without a year.
 */
export function formatMonthDayRange({ start, end }: { start: MonthDay; end: MonthDay }, locale: Locale): string {
  if (start.month === end.month && start.day === end.day) return formatMonthDay(start, locale);
  const bothDays = () => `${formatMonthDay(start, locale)} – ${formatMonthDay(end, locale)}`;
  if (isOwn(locale)) {
    if (start.month !== end.month) return bothDays();
    return own[locale].dayMonth(`${start.day}–${end.day}`, own[locale].months[end.month - 1] ?? "");
  }
  if (ofYear2000(end) < ofYear2000(start)) return bothDays();
  return dateFormat(locale, monthDayOptions).formatRange(ofYear2000(start), ofYear2000(end));
}
