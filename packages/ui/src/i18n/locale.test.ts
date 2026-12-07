import { describe, expect, it } from "vitest";
import { detectLocale } from "./locale.ts";

describe("detectLocale", () => {
  it.each([
    [["ru-RU"], "ru"],
    [["de", "ru"], "ru"],
    [["en-GB", "ru"], "en"],
    [["RU"], "ru"],
    [["de"], "en"],
    [[], "en"],
    [["rus"], "en"],
  ] as const)("%j → %s", (languages, expected) => {
    expect(detectLocale(languages)).toBe(expected);
  });
});
