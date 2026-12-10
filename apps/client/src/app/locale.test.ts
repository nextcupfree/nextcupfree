import { describe, expect, it } from "vitest";
import { initialLocale, localeStorageKey, persistLocale } from "./locale.ts";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
}

describe("locale", () => {
  it("prefers the saved choice", () => {
    expect(initialLocale(memoryStorage({ [localeStorageKey]: "en" }), ["ru-RU"])).toBe("en");
    expect(initialLocale(memoryStorage({ [localeStorageKey]: "kk" }), ["ru-RU"])).toBe("kk");
    expect(initialLocale(memoryStorage({ [localeStorageKey]: "de" }), ["ru-RU"])).toBe("de");
  });

  it("falls back to the browser languages for a missing or invalid choice", () => {
    expect(initialLocale(memoryStorage(), ["ru-RU"])).toBe("ru");
    expect(initialLocale(memoryStorage(), ["uz-UZ"])).toBe("uz");
    expect(initialLocale(memoryStorage(), ["kk-KZ", "ru"])).toBe("kk");
    expect(initialLocale(memoryStorage(), ["de-AT"])).toBe("de");
    expect(initialLocale(memoryStorage({ [localeStorageKey]: "fr" }), ["fr", "en"])).toBe("en");
  });

  it("survives storage errors", () => {
    const broken = { getItem: () => { throw new Error("denied"); } };
    expect(initialLocale(broken, ["ru"])).toBe("ru");
  });

  it("persists the choice and sets the document language", () => {
    const storage = memoryStorage();
    persistLocale("en", storage);
    expect(storage.data.get(localeStorageKey)).toBe("en");
    expect(document.documentElement.lang).toBe("en");
  });
});
