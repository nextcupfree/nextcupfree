import { afterEach, describe, expect, it, vi } from "vitest";
import { formatFullDate, formatGiftRange, formatMonth, formatMonthDay } from "./birthday.ts";

// Intl puts thin or no-break spaces around the dash; the tests compare plain ones.
const plain = (s: string) => s.replace(/\s/g, " ");

describe("formatGiftRange", () => {
  it.each([
    ["de", "9.–23. März"],
    ["kk", "9–23 наурыз"],
    ["ru", "9–23 марта"],
  ] as const)("names the month once inside one month in %s", (locale, text) => {
    expect(plain(formatGiftRange({ start: { month: 3, day: 9 }, end: { month: 3, day: 23 } }, locale))).toBe(text);
  });

  it.each([
    ["de", "28. Februar – 6. März"],
    ["kk", "28 ақпан – 6 наурыз"],
  ] as const)("names both months across a month in %s", (locale, text) => {
    expect(plain(formatGiftRange({ start: { month: 2, day: 28 }, end: { month: 3, day: 6 } }, locale))).toBe(text);
  });

  it.each([
    ["de", "30. Dezember – 5. Januar"],
    ["kk", "30 желтоқсан – 5 қаңтар"],
  ] as const)("names no year across the new year in %s", (locale, text) => {
    expect(plain(formatGiftRange({ start: { month: 12, day: 30 }, end: { month: 1, day: 5 } }, locale))).toBe(text);
  });
});

// Chrome has no Kazakh and Uzbek date names («M03 16»): these languages must not ask Intl at all.
describe("dates in the languages Chrome does not know", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ["kk", "Наурыз", "16 наурыз", "9–23 наурыз", "28 ақпан – 6 наурыз", "16 наурыз", "2028 ж. 10 қаңтар"],
    ["uz", "Mart", "16-mart", "9–23-mart", "28-fevral – 6-mart", "16-mart", "10-yanvar, 2028"],
  ] as const)("%s", (locale, month, day, inside, across, single, full) => {
    vi.stubGlobal("Intl", {
      DateTimeFormat: class {
        constructor() {
          throw new Error("no date names");
        }
      },
    });
    const date = { month: 3, day: 16 };
    expect(formatMonth(3, locale)).toBe(month);
    expect(formatMonthDay(date, locale)).toBe(day);
    expect(formatGiftRange({ start: { month: 3, day: 9 }, end: { month: 3, day: 23 } }, locale)).toBe(inside);
    expect(formatGiftRange({ start: { month: 2, day: 28 }, end: { month: 3, day: 6 } }, locale)).toBe(across);
    expect(formatGiftRange({ start: date, end: date }, locale)).toBe(single);
    expect(formatFullDate(new Date(2028, 0, 10, 12), locale)).toBe(full);
  });
});
