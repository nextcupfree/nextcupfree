import { describe, expect, it } from "vitest";
import { detectLocale, locales } from "./locale.ts";

describe("locales", () => {
  it("lists the five UI languages, Russian first", () => {
    expect(locales).toEqual(["ru", "en", "kk", "uz", "de"]);
  });
});

describe("detectLocale", () => {
  it.each([
    [["ru-RU"], "ru"],
    [["RU"], "ru"],
    [["en-GB", "ru"], "en"],
    [["kk"], "kk"],
    [["kk-KZ"], "kk"],
    [["uz"], "uz"],
    [["uz-UZ"], "uz"],
    [["uz-Latn"], "uz"],
    [["uz-Latn-UZ"], "uz"],
    [["uz-Cyrl-UZ"], "uz"],
    [["de"], "de"],
    [["de-AT"], "de"],
    [["DE-ch"], "de"],
    [["de", "ru"], "de"],
    [["fr"], "en"],
    [["fr-FR", "kk-KZ", "ru"], "kk"],
    [[], "en"],
    [["rus"], "en"],
    [["kaz"], "en"],
    [["deu"], "en"],
  ] as const)("%j → %s", (languages, expected) => {
    expect(detectLocale(languages)).toBe(expected);
  });
});
