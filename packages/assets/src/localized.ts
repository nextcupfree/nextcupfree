import type { LocalizedText } from "./types.ts";

/** A UI language: a key of `LocalizedText`. */
export type TextLocale = keyof LocalizedText;

/** The text in the UI language; English when that language has no (or an empty) translation. */
export function textFor(text: LocalizedText, locale: TextLocale): string {
  return text[locale] || text.en;
}
