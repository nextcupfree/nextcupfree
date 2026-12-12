import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { stubChromeIntl } from "../testing.ts";
import {
  decimalSeparator,
  formatDate,
  formatMonth,
  formatMonthDay,
  formatMonthDayRange,
  formatNumber,
  formatRelativeMinutes,
  formatWeekday,
} from "./format.ts";

// Intl puts thin and no-break spaces between groups and around dashes; the tests compare plain ones.
const plain = (s: string) => s.replace(/\s/g, " ");

let restore: () => void;
beforeEach(() => {
  restore = stubChromeIntl();
});
afterEach(() => restore());

const twelve = Array.from({ length: 12 }, (_, i) => i);

describe("stubChromeIntl", () => {
  it("refuses kk and uz, keeps the other languages and the plural rules", () => {
    expect(() => new Intl.NumberFormat("kk")).toThrow("Chrome has no date and number data");
    expect(() => new Intl.DateTimeFormat(["uz-Latn-UZ"])).toThrow();
    expect(() => new Intl.RelativeTimeFormat("kk-KZ")).toThrow();
    expect(new Intl.NumberFormat("en").format(1000)).toBe("1,000");
    expect(new Intl.PluralRules("kk").select(1)).toBe("one");
  });
});

describe("formatDate", () => {
  const at = "2026-03-07T09:05:00Z";

  it.each([
    ["kk", "dateTime", "2026 ж. 07 нау., 09:05"],
    ["kk", "shortDateTime", "07.03.26, 09:05"],
    ["kk", "date", "2026 ж. 07 нау."],
    ["kk", "longDate", "2026 ж. 7 наурыз"],
    ["kk", "dayMonth", "7 наурыз"],
    ["kk", "monthYear", "2026 ж. наурыз"],
    ["uz", "dateTime", "7-mar, 2026, 09:05"],
    ["uz", "shortDateTime", "07/03/26, 09:05"],
    ["uz", "date", "7-mar, 2026"],
    ["uz", "longDate", "7-mart, 2026"],
    ["uz", "dayMonth", "7-mart"],
    ["uz", "monthYear", "mart, 2026"],
    ["ru", "dateTime", "7 мар. 2026 г., 09:05"],
    ["ru", "shortDateTime", "07.03.2026, 09:05"],
    ["ru", "date", "7 мар. 2026 г."],
    ["ru", "longDate", "7 марта 2026 г."],
    ["ru", "dayMonth", "7 марта"],
    ["ru", "monthYear", "март 2026 г."],
    ["en", "dateTime", "Mar 7, 2026, 9:05 AM"],
    ["en", "shortDateTime", "3/7/26, 9:05 AM"],
    ["en", "date", "Mar 7, 2026"],
    ["en", "longDate", "March 7, 2026"],
    ["en", "dayMonth", "March 7"],
    ["en", "monthYear", "March 2026"],
    ["de", "dateTime", "07.03.2026, 09:05"],
    ["de", "shortDateTime", "07.03.26, 09:05"],
    ["de", "date", "07.03.2026"],
    ["de", "longDate", "7. März 2026"],
    ["de", "dayMonth", "7. März"],
    ["de", "monthYear", "März 2026"],
  ] as const)("%s %s → %s", (locale, style, text) => {
    expect(plain(formatDate(at, locale, style, "UTC"))).toBe(text);
  });

  it("names every month, short and long", () => {
    const names = (locale: "kk" | "uz", style: "date" | "dayMonth") => twelve.map((m) => formatDate(Date.UTC(2026, m, 5), locale, style, "UTC"));
    expect(names("kk", "date").map((s) => s.replace("2026 ж. 05 ", ""))).toEqual(["қаң.", "ақп.", "нау.", "сәу.", "мам.", "мау.", "шіл.", "там.", "қыр.", "қаз.", "қар.", "жел."]);
    expect(names("uz", "date").map((s) => s.replace(/^5-|, 2026$/g, ""))).toEqual(["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"]);
    expect(names("kk", "dayMonth").map((s) => s.slice(2))).toEqual(["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"]);
    expect(names("uz", "dayMonth").map((s) => s.slice(2))).toEqual(["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"]);
  });

  it("uses the time zone, and writes midnight as 00:00", () => {
    expect(formatDate("2026-12-31T19:00:00Z", "kk", "dateTime", "Asia/Almaty")).toBe("2027 ж. 01 қаң., 00:00");
    expect(formatDate("2026-12-31T19:00:00Z", "uz", "dateTime", "Asia/Tashkent")).toBe("1-yan, 2027, 00:00");
  });

  it("takes the device's time zone and the date with time by default", () => {
    const local = new Date(2026, 2, 7, 23, 5);
    expect(formatDate(local, "kk")).toBe("2026 ж. 07 нау., 23:05");
    expect(formatDate(local.getTime(), "uz")).toBe("7-mar, 2026, 23:05");
  });

  it.each(["kk", "uz", "ru"] as const)("throws on an invalid date in %s", (locale) => {
    expect(() => formatDate("not a date", locale)).toThrow(RangeError);
  });
});

describe("formatWeekday", () => {
  const week = [1, 2, 3, 4, 5, 6, 7];
  it.each([
    ["kk", ["дүйсенбі", "сейсенбі", "сәрсенбі", "бейсенбі", "жұма", "сенбі", "жексенбі"]],
    ["uz", ["dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba", "yakshanba"]],
    ["ru", ["понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье"]],
    ["en", ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]],
  ] as const)("%s", (locale, names) => {
    expect(week.map((day) => formatWeekday(day, locale))).toEqual(names);
  });
});

describe("formatNumber", () => {
  const rating = { minimumFractionDigits: 1, maximumFractionDigits: 1 } as const;
  const percentChange = { style: "percent", maximumFractionDigits: 0, signDisplay: "exceptZero" } as const;

  it.each(["kk", "uz"] as const)("groups with spaces and has a decimal comma in %s", (locale) => {
    expect([999, 1234, 1_234_567, -12_345.6, 0].map((n) => plain(formatNumber(n, locale)))).toEqual(["999", "1 234", "1 234 567", "-12 345,6", "0"]);
    expect(formatNumber(4.5, locale, rating)).toBe("4,5");
    expect(formatNumber(-0.3, locale, { ...rating, signDisplay: "exceptZero" })).toBe("-0,3");
  });

  it.each(["kk", "uz"] as const)("writes the percent sign without a space in %s", (locale) => {
    expect(formatNumber(0.456, locale, { style: "percent", maximumFractionDigits: 0 })).toBe("46%");
    expect([0.12, -0.12, 0].map((n) => formatNumber(n, locale, percentChange))).toEqual(["+12%", "-12%", "0%"]);
    expect(plain(formatNumber(12.5, locale, { style: "percent", maximumFractionDigits: 0 }))).toBe("1 250%");
  });

  it("keeps the other languages' own formats", () => {
    expect(plain(formatNumber(12_345.6, "ru"))).toBe("12 345,6");
    expect(formatNumber(12_345.6, "en")).toBe("12,345.6");
    expect(formatNumber(12_345.6, "de")).toBe("12.345,6");
    expect(plain(formatNumber(0.46, "ru", { style: "percent" }))).toBe("46 %");
    expect(formatNumber(0.46, "en", { style: "percent" })).toBe("46%");
  });

  it("does not mix up options of the same language", () => {
    expect(formatNumber(4, "kk", rating)).toBe("4,0");
    expect(formatNumber(4, "kk")).toBe("4");
  });
});

describe("decimalSeparator", () => {
  it.each([["ru", ","], ["en", "."], ["kk", ","], ["uz", ","], ["de", ","]] as const)("%s → %s", (locale, separator) => {
    expect(decimalSeparator(locale)).toBe(separator);
  });
});

describe("formatRelativeMinutes", () => {
  it.each([
    ["kk", ["осы минут", "1 минут бұрын", "90 минут бұрын", "2 минуттан кейін"]],
    ["uz", ["shu daqiqada", "1 daqiqa oldin", "90 daqiqa oldin", "2 daqiqadan keyin"]],
    ["ru", ["в эту минуту", "1 минуту назад", "90 минут назад", "через 2 минуты"]],
    ["en", ["this minute", "1 minute ago", "90 minutes ago", "in 2 minutes"]],
  ] as const)("%s", (locale, texts) => {
    expect([0, -1, -90, 2].map((minutes) => formatRelativeMinutes(minutes, locale))).toEqual(texts);
  });

  it("groups a long time", () => {
    expect(plain(formatRelativeMinutes(-1500, "kk"))).toBe("1 500 минут бұрын");
  });
});

describe("months and days without a year", () => {
  it.each([
    ["kk", "Наурыз", "16 наурыз", "9–23 наурыз", "28 ақпан – 6 наурыз", "30 желтоқсан – 5 қаңтар", "16 наурыз"],
    ["uz", "Mart", "16-mart", "9–23-mart", "28-fevral – 6-mart", "30-dekabr – 5-yanvar", "16-mart"],
    ["ru", "март", "16 марта", "9–23 марта", "28 февраля – 6 марта", "30 декабря – 5 января", "16 марта"],
    ["de", "März", "16. März", "9.–23. März", "28. Februar – 6. März", "30. Dezember – 5. Januar", "16. März"],
  ] as const)("%s", (locale, month, day, inside, across, newYear, single) => {
    const date = { month: 3, day: 16 };
    expect(formatMonth(3, locale)).toBe(month);
    expect(formatMonthDay(date, locale)).toBe(day);
    expect(plain(formatMonthDayRange({ start: { month: 3, day: 9 }, end: { month: 3, day: 23 } }, locale))).toBe(inside);
    expect(plain(formatMonthDayRange({ start: { month: 2, day: 28 }, end: { month: 3, day: 6 } }, locale))).toBe(across);
    expect(plain(formatMonthDayRange({ start: { month: 12, day: 30 }, end: { month: 1, day: 5 } }, locale))).toBe(newYear);
    expect(formatMonthDayRange({ start: date, end: date }, locale)).toBe(single);
  });
});
