import { stubChromeIntl } from "@nextcupfree/ui/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { formatRubles, maxReceiptAmount, parseRubles, rublesInput } from "./money.ts";

// Chrome has no Kazakh and Uzbek number data.
let restore: () => void;
beforeEach(() => {
  restore = stubChromeIntl();
});
afterEach(() => restore());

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
    [123450, "kk", "1 234,50 ₽"],
    [123450, "uz", "1 234,50 ₽"],
    [123450, "de", "1.234,50 ₽"],
  ] as const)("%i in %s → %s", (kopecks, locale, text) => {
    expect(plain(formatRubles(kopecks, locale))).toBe(text);
  });
});

describe("rublesInput", () => {
  it.each([
    [56000, "ru", "560"],
    [56000, "de", "560"],
    [49990, "ru", "499,9"],
    [49990, "en", "499.9"],
    [49990, "kk", "499,9"],
    [49990, "uz", "499,9"],
    [49990, "de", "499,9"],
    [49905, "de", "499,05"],
    [49905, "en", "499.05"],
  ] as const)("%i kopecks in %s → %s (the decimal separator of the language)", (kopecks, locale, text) => {
    expect(rublesInput(kopecks, locale)).toBe(text);
  });

  it("gives back text that parseRubles reads", () => {
    for (const locale of ["ru", "en", "kk", "uz", "de"] as const) expect(parseRubles(rublesInput(123456, locale))).toBe(123456);
  });
});
