// Mirrors apps/client/src/app/locale.ts; keep behavior in sync (`savedLocale` is admin-only: sign-in adopts the Staff locale).
// The staff interface language: saved choice, else the browser languages.
import { detectLocale, locales, type Locale } from "@nextcupfree/ui";

export const localeStorageKey = "ncf.admin.locale";

export function isLocale(value: string | null | undefined): value is Locale {
  return typeof value === "string" && (locales as readonly string[]).includes(value);
}

/** The language chosen on this device, if any. */
export function savedLocale(storage: Pick<Storage, "getItem"> = localStorage): Locale | undefined {
  const saved = safeGet(storage);
  return isLocale(saved) ? saved : undefined;
}

export function initialLocale(storage: Pick<Storage, "getItem"> = localStorage, languages: readonly string[] = navigator.languages): Locale {
  return savedLocale(storage) ?? detectLocale(languages);
}

// The language of the running app, for `Accept-Language` on protocol requests (the server
// writes emails in it). Set by the app on every switch; before the first one it is the
// language the app starts with.
let active: Locale | undefined;

export function activeLocale(): Locale {
  return active ?? initialLocale();
}

export function setActiveLocale(locale: Locale): void {
  active = locale;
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
