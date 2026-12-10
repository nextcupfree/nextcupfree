import type { Locale } from "./locale.ts";

/** Plural forms keyed by `Intl.PluralRules` categories; `other` is the fallback. */
export type PluralMessage = { one: string; few?: string; many?: string; other: string };

/** A string with `{name}` placeholders, or plural forms selected by the `count` param. */
export type Message = string | PluralMessage;

export type MessageParams = Readonly<Record<string, string | number>>;

export type Messages = Readonly<Record<string, Message>>;

/** Messages of one module in every UI language. */
export type MessageBundle<M extends Messages> = {
  readonly ru: M;
} & { readonly [L in Exclude<Locale, "ru">]: { readonly [K in keyof M]: Message } };

/**
 * Declares the messages of one module. The Russian set defines the keys;
 * every other language must have exactly the same keys (a missing language,
 * a missing key or an extra key is a type error). `checkBundles` checks
 * the placeholders.
 */
export function defineMessages<M extends Messages>(
  bundle: { ru: M } & { [L in Exclude<Locale, "ru">]: NoInfer<{ [K in keyof M]: Message }> },
): MessageBundle<M> {
  return bundle;
}

const pluralRules = new Map<Locale, Intl.PluralRules>();
const numberFormats = new Map<Locale, Intl.NumberFormat>();

function pluralRulesFor(locale: Locale): Intl.PluralRules {
  let rules = pluralRules.get(locale);
  if (!rules) {
    rules = new Intl.PluralRules(locale);
    pluralRules.set(locale, rules);
  }
  return rules;
}

function numberFormatFor(locale: Locale): Intl.NumberFormat {
  let format = numberFormats.get(locale);
  if (!format) {
    format = new Intl.NumberFormat(locale);
    numberFormats.set(locale, format);
  }
  return format;
}

function selectPlural(message: PluralMessage, locale: Locale, count: unknown): string {
  if (typeof count !== "number") return message.other;
  const category = pluralRulesFor(locale).select(count);
  switch (category) {
    case "one":
      return message.one;
    case "few":
      return message.few ?? message.other;
    case "many":
      return message.many ?? message.other;
    default:
      return message.other;
  }
}

function interpolate(template: string, locale: Locale, key: string, params: MessageParams | undefined): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = params?.[name];
    if (value === undefined) {
      if (import.meta.env.DEV) console.warn("[ui/i18n] missing param", { key, param: name });
      return placeholder;
    }
    return typeof value === "number" ? numberFormatFor(locale).format(value) : value;
  });
}

/** Resolves one message of a bundle in the given language. */
export function translate<M extends Messages>(
  bundle: MessageBundle<M>,
  locale: Locale,
  key: keyof M & string,
  params?: MessageParams,
): string {
  // A bundle from plain JS may lack a language; English is the fallback, as for LocalizedText.
  const messages: Readonly<Record<string, Message>> | undefined = bundle[locale] ?? bundle.en;
  const message: Message | undefined = messages[key];
  if (message === undefined) {
    if (import.meta.env.DEV) console.warn("[ui/i18n] missing message", { key, locale });
    return key;
  }
  const template = typeof message === "string" ? message : selectPlural(message, locale, params?.["count"]);
  return interpolate(template, locale, key, params);
}
