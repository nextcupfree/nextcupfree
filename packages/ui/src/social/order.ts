import type { Locale } from "../i18n/locale.ts";

/** Social providers the apps know how to show. */
export const socialProviders = ["telegram", "yandex", "vk", "google", "apple"] as const;

export type SocialProvider = (typeof socialProviders)[number];

// Russian, Kazakh and Uzbek speakers mostly have Yandex ID and VK ID; elsewhere
// Google and Apple accounts are the common ones, then Telegram.
const yandexFirst: readonly SocialProvider[] = ["yandex", "vk", "telegram", "google", "apple"];
const googleFirst: readonly SocialProvider[] = ["google", "apple", "telegram", "yandex", "vk"];

const orderByLocale: Record<Locale, readonly SocialProvider[]> = {
  ru: yandexFirst,
  kk: yandexFirst,
  uz: yandexFirst,
  en: googleFirst,
  de: googleFirst,
};

export function isSocialProvider(value: string): value is SocialProvider {
  return (socialProviders as readonly string[]).includes(value);
}

/**
 * The providers to show, in the order that suits the interface language.
 * Only providers the server lists in `/meta.socialProviders` are kept;
 * ids this app does not know are dropped.
 */
export function orderProviders(enabled: readonly string[] | undefined, locale: Locale): SocialProvider[] {
  const listed = new Set(enabled ?? []);
  return orderByLocale[locale].filter((provider) => listed.has(provider));
}
