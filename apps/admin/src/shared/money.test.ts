import { describe, expect, it } from "vitest";
import { formatRubles, maxReceiptAmount, parseRubles } from "./money.ts";

describe("parseRubles", () => {
  it.each([
    ["499,90", 49990],
    ["499.9", 49990],
    ["500", 50000],
    [" 1 234,5 ", 123450],
    ["0,01", 1],
    ["1000000", maxReceiptAmount],
  ])("%s → %i kopecks", (text, kopecks) => {
    expect(parseRubles(text)).toBe(kopecks);
  });

  it.each(["", "abc", "1,234", "0", "0,00", "-5", "1e3", "1000000,01"])("refuses %j", (text) => {
    expect(parseRubles(text)).toBeUndefined();
  });
});

describe("formatRubles", () => {
  const plain = (s: string) => s.replace(/\s/g, " ");
  it.each([
    [49990, "ru", "499,90 ₽"],
    [50000, "ru", "500 ₽"],
    [123450, "ru", "1 234,50 ₽"],
    [123450, "en", "1,234.50 ₽"],
  ] as const)("%i in %s → %s", (kopecks, locale, text) => {
    expect(plain(formatRubles(kopecks, locale))).toBe(text);
  });
});
