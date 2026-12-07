// Mirrors apps/client/src/app/locale.ts; keep behavior in sync.
// The staff interface language: saved choice, else the browser languages.
import { detectLocale, locales, type Locale } from "@nextcupfree/ui";

export const localeStorageKey = "ncf.admin.locale";

function isLocale(value: string | null): value is Locale {
  return value !== null && (locales as readonly string[]).includes(value);
}

export function initialLocale(storage: Pick<Storage, "getItem"> = localStorage, languages: readonly string[] = navigator.languages): Locale {
  const saved = safeGet(storage);
  return isLocale(saved) ? saved : detectLocale(languages);
}

export function persistLocale(locale: Locale, storage: Pick<Storage, "setItem"> = localStorage): void {
  try {
    storage.setItem(localeStorageKey, locale);
  } catch {
    // Private mode or storage disabled: the choice lasts for this page only.
  }
  document.documentElement.lang = locale;
}

function safeGet(storage: Pick<Storage, "getItem">): string | null {
  try {
    return storage.getItem(localeStorageKey);
  } catch {
    return null;
  }
}
