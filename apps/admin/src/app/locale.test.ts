// Mirrors apps/client/src/app/locale.test.ts; keep behavior in sync.
import { describe, expect, it } from "vitest";
import { initialLocale, localeStorageKey, persistLocale } from "./locale.ts";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
}

describe("locale", () => {
  it("prefers the saved choice", () => {
    expect(initialLocale(memoryStorage({ [localeStorageKey]: "en" }), ["ru-RU"])).toBe("en");
  });

  it("falls back to the browser languages for a missing or invalid choice", () => {
    expect(initialLocale(memoryStorage(), ["ru-RU"])).toBe("ru");
    expect(initialLocale(memoryStorage({ [localeStorageKey]: "de" }), ["de", "en"])).toBe("en");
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
