import { describe, expect, it } from "vitest";
import { isLocale, locales, preferredLocale } from "./locale.ts";

describe("locales", () => {
  it("are the five protocol locales", () => {
    expect([...locales]).toEqual(["ru", "en", "kk", "uz", "de"]);
    for (const l of locales) expect(isLocale(l)).toBe(true);
    for (const v of ["fr", "RU", "", "uz-Latn", undefined, 1]) expect(isLocale(v)).toBe(false);
  });
});

describe("preferredLocale", () => {
  it.each([
    // no header, nothing supported
    [undefined, "ru"],
    ["", "ru"],
    ["   ", "ru"],
    ["fr", "ru"],
    ["fr-FR, es;q=0.9", "ru"],
    // one tag, matched by its first subtag, any case
    ["en", "en"],
    ["EN-gb", "en"],
    ["kk-KZ", "kk"],
    ["de-AT", "de"],
    ["uz", "uz"],
    ["uz-Latn", "uz"],
    ["uz-UZ", "uz"],
    ["uz-Latn-UZ", "uz"],
    ["uz-Cyrl", "uz"],
    // q-values: the highest supported wins, list order breaks ties
    ["fr-FR, uz-Latn;q=0.9, ru;q=0.8", "uz"],
    ["ru;q=0.5, de;q=0.9", "de"],
    ["de;q=0.8, en;q=0.8", "de"],
    ["en;q=0.8, de;q=0.80", "en"],
    ["ru;q=0.3, kk-KZ", "kk"],
    ["de;Q=0.4, en;q=0.5", "en"],
    ["en;q=1.000, de", "en"],
    // q=0 means "not acceptable", * is skipped
    ["en;q=0, de;q=0.1", "de"],
    ["en;q=0", "ru"],
    ["en;q=0.000", "ru"],
    ["*", "ru"],
    ["*, en;q=0.5", "en"],
    ["fr, *;q=0.9", "ru"],
    // whitespace and empty list elements are tolerated
    ["  de-AT ;  q=0.7 ,en;q=0.2", "de"],
    ["de,,en", "de"],
    // malformed → ru
    ["en;q=2", "ru"],
    ["en;q=1.5, de", "ru"],
    ["en;q=abc", "ru"],
    ["en;q=", "ru"],
    ["en;q=0.1234", "ru"],
    ["de;q=0.5;x=1", "ru"],
    ["@@@", "ru"],
    ["en-", "ru"],
    ["-en", "ru"],
    ["kk-KZ;q=0.9, @", "ru"],
    ["toolongtag", "ru"],
    ["en_US", "ru"],
    [";;q=x,@@", "ru"],
  ] as const)("%j → %s", (header, want) => {
    expect(preferredLocale(header)).toBe(want);
  });
});
