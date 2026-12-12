import { afterEach, describe, expect, it, vi } from "vitest";
import { stubChromeIntl } from "../testing.ts";
import { defineMessages, translate } from "./messages.ts";

const bundle = defineMessages({
  ru: {
    hello: "Привет, {name}!",
    stamps: { one: "{count} отметка", few: "{count} отметки", many: "{count} отметок", other: "{count} отметки" },
  },
  en: {
    hello: "Hello, {name}!",
    stamps: { one: "{count} stamp", other: "{count} stamps" },
  },
  kk: {
    hello: "Сәлем, {name}!",
    stamps: { one: "{count} белгі", other: "{count} белгілер" },
  },
  uz: {
    hello: "Salom, {name}!",
    stamps: { one: "{count} belgi", other: "{count} ta belgi" },
  },
  de: {
    hello: "Hallo, {name}!",
    stamps: { one: "{count} Stempel", other: "{count} Stempel gesamt" },
  },
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("translate", () => {
  it("interpolates params", () => {
    expect(translate(bundle, "ru", "hello", { name: "Аня" })).toBe("Привет, Аня!");
    expect(translate(bundle, "en", "hello", { name: "Ann" })).toBe("Hello, Ann!");
  });

  it.each([
    [0, "0 отметок"],
    [1, "1 отметка"],
    [2, "2 отметки"],
    [5, "5 отметок"],
    [11, "11 отметок"],
    [21, "21 отметка"],
    [22, "22 отметки"],
  ])("selects the Russian plural form for %i", (count, expected) => {
    expect(translate(bundle, "ru", "stamps", { count })).toBe(expected);
  });

  it.each([
    [1, "1 stamp"],
    [2, "2 stamps"],
    [0, "0 stamps"],
  ])("selects the English plural form for %i", (count, expected) => {
    expect(translate(bundle, "en", "stamps", { count })).toBe(expected);
  });

  it.each([
    ["kk", 1, "1 белгі"],
    ["kk", 2, "2 белгілер"],
    ["kk", 0, "0 белгілер"],
    ["uz", 1, "1 belgi"],
    ["uz", 5, "5 ta belgi"],
    ["de", 1, "1 Stempel"],
    ["de", 2, "2 Stempel gesamt"],
    ["de", 21, "21 Stempel gesamt"],
  ] as const)("selects the %s plural form for %i", (locale, count, expected) => {
    expect(translate(bundle, locale, "stamps", { count })).toBe(expected);
  });

  it("falls back to `other` when count is missing", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(translate(bundle, "en", "stamps")).toBe("{count} stamps");
  });

  it("leaves a missing param in place and warns", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(translate(bundle, "en", "hello")).toBe("Hello, {name}!");
    expect(warn).toHaveBeenCalledWith("[ui/i18n] missing param", { key: "hello", param: "name" });
  });

  it("formats numbers for the locale", () => {
    expect(translate(bundle, "en", "stamps", { count: 1000 })).toBe("1,000 stamps");
    expect(translate(bundle, "de", "stamps", { count: 1000 })).toBe("1.000 Stempel gesamt");
  });

  it("formats Kazakh and Uzbek numbers without the browser's data", () => {
    const restore = stubChromeIntl();
    try {
      expect(translate(bundle, "kk", "stamps", { count: 1000 }).replace(/\s/g, " ")).toBe("1 000 белгілер");
      expect(translate(bundle, "uz", "stamps", { count: 1000 }).replace(/\s/g, " ")).toBe("1 000 ta belgi");
    } finally {
      restore();
    }
  });
});

describe("defineMessages", () => {
  it("rejects a bundle whose keys differ from Russian in any language", () => {
    defineMessages({
      ru: { a: "а", b: "б" },
      // @ts-expect-error `b` is missing in en
      en: { a: "a" },
      kk: { a: "а", b: "б" },
      uz: { a: "a", b: "b" },
      de: { a: "a", b: "b" },
    });
    defineMessages({
      ru: { a: "а" },
      // @ts-expect-error `c` does not exist in ru
      en: { a: "a", c: "c" },
      kk: { a: "а" },
      uz: { a: "a" },
      de: { a: "a" },
    });
    defineMessages({
      ru: { a: "а", b: "б" },
      en: { a: "a", b: "b" },
      kk: { a: "а", b: "б" },
      uz: { a: "a", b: "b" },
      // @ts-expect-error `b` is missing in de
      de: { a: "a" },
    });
  });

  it("requires every language", () => {
    // @ts-expect-error `de` is missing
    defineMessages({ ru: { a: "а" }, en: { a: "a" }, kk: { a: "а" }, uz: { a: "a" } });
    // @ts-expect-error `kk` and `uz` are missing
    defineMessages({ ru: { a: "а" }, en: { a: "a" }, de: { a: "a" } });
  });
});
