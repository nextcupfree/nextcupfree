import { stubChromeIntl } from "@nextcupfree/ui/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { formatRubles } from "./money.ts";

// Chrome has no Kazakh and Uzbek number data.
let restore: () => void;
beforeEach(() => {
  restore = stubChromeIntl();
});
afterEach(() => restore());

describe("formatRubles", () => {
  // Intl uses no-break and narrow no-break spaces; the tests compare plain ones.
  const plain = (s: string) => s.replace(/\s/g, " ");

  it.each([
    [49990, "ru", "499,90 ₽"],
    [50000, "ru", "500 ₽"],
    [123450, "ru", "1 234,50 ₽"],
    [49990, "en", "499.90 ₽"],
    [50000, "en", "500 ₽"],
    [123450, "en", "1,234.50 ₽"],
    [49990, "kk", "499,90 ₽"],
    [123450, "kk", "1 234,50 ₽"],
    [49990, "uz", "499,90 ₽"],
    [123450, "uz", "1 234,50 ₽"],
    [49990, "de", "499,90 ₽"],
    [50000, "de", "500 ₽"],
    [123450, "de", "1.234,50 ₽"],
  ] as const)("%i kopecks in %s → %s", (kopecks, locale, text) => {
    expect(plain(formatRubles(kopecks, locale))).toBe(text);
  });

  it("shows kopecks only when there are some", () => {
    expect(plain(formatRubles(100, "de"))).toBe("1 ₽");
    expect(plain(formatRubles(101, "de"))).toBe("1,01 ₽");
  });
});
