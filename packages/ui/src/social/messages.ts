import { defineMessages, translate } from "../i18n/messages.ts";
import type { Locale } from "../i18n/locale.ts";
import type { SocialProvider } from "./order.ts";

export const socialMessages = defineMessages({
  ru: {
    "provider.telegram": "Telegram",
    "provider.yandex": "Яндекс ID",
    "provider.vk": "VK ID",
    "provider.google": "Google",
    "provider.apple": "Apple",
  },
  en: {
    "provider.telegram": "Telegram",
    "provider.yandex": "Yandex ID",
    "provider.vk": "VK ID",
    "provider.google": "Google",
    "provider.apple": "Apple",
  },
  kk: {
    "provider.telegram": "Telegram",
    "provider.yandex": "Яндекс ID",
    "provider.vk": "VK ID",
    "provider.google": "Google",
    "provider.apple": "Apple",
  },
  uz: {
    "provider.telegram": "Telegram",
    "provider.yandex": "Yandex ID",
    "provider.vk": "VK ID",
    "provider.google": "Google",
    "provider.apple": "Apple",
  },
  de: {
    "provider.telegram": "Telegram",
    "provider.yandex": "Yandex ID",
    "provider.vk": "VK ID",
    "provider.google": "Google",
    "provider.apple": "Apple",
  },
});

/** The provider's name as people know it, for texts like «Кабинет привязан: Яндекс ID». */
export function socialProviderLabel(provider: SocialProvider, locale: Locale): string {
  return translate(socialMessages, locale, `provider.${provider}`);
}
