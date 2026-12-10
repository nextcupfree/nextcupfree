import { describe, expect, it } from "vitest";
import { formatGiftRange } from "./birthday.ts";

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
