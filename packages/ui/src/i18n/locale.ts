/** UI languages. Every user-facing string exists in each of them. */
export type Locale = "ru" | "en";

export const locales: readonly Locale[] = ["ru", "en"];

/**
 * Picks the UI language from the browser's preferred languages
 * (`navigator.languages`): the first entry that is Russian or English wins,
 * anything else falls back to English.
 */
export function detectLocale(languages: readonly string[]): Locale {
  for (const language of languages) {
    const tag = language.toLowerCase();
    if (tag === "ru" || tag.startsWith("ru-")) return "ru";
    if (tag === "en" || tag.startsWith("en-")) return "en";
  }
  return "en";
}
