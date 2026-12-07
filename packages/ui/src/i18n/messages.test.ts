import { afterEach, describe, expect, it, vi } from "vitest";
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
  });
});

describe("defineMessages", () => {
  it("rejects a bundle whose English keys differ", () => {
    defineMessages({
      ru: { a: "а", b: "б" },
      // @ts-expect-error `b` is missing in en
      en: { a: "a" },
    });
    defineMessages({
      ru: { a: "а" },
      // @ts-expect-error `c` does not exist in ru
      en: { a: "a", c: "c" },
    });
  });
});
