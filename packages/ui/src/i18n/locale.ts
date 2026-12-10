/**
 * UI languages (docs/protocol.md «Языки»). Every user-facing string exists in
 * each of them. `kk` is Kazakh in Cyrillic, `uz` is Uzbek in Latin script.
 */
export type Locale = "ru" | "en" | "kk" | "uz" | "de";

export const locales: readonly Locale[] = ["ru", "en", "kk", "uz", "de"];

/**
 * Picks the UI language from the browser's preferred languages
 * (`navigator.languages`): the first entry whose primary subtag is a UI
 * language wins (`kk-KZ` → kk, `uz-Latn-UZ` → uz, `de-AT` → de), anything
 * else falls back to English.
 */
export function detectLocale(languages: readonly string[]): Locale {
  for (const language of languages) {
    const primary = language.toLowerCase().split("-")[0];
    const match = locales.find((locale) => locale === primary);
    if (match) return match;
  }
  return "en";
}
