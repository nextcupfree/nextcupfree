import { defineMessages } from "@nextcupfree/ui";

export const socialMessages = defineMessages({
  ru: {
    "social.title": "Привязать кабинет",
    "social.why": "Чтобы не потерять карты при смене телефона",
    "social.linked": "Кабинет привязан: {provider}",
    "social.unlink": "Отвязать",
    "social.manage": "Управлять в настройках",
    "social.restoreWith": "Восстановить карты через",
    "social.restored": "Карты восстановлены.",
    "social.working": "Проверяем вход…",
    "social.notLinked": "Этот кабинет ещё не привязан к картам. Привяжите его на старом телефоне в карточке или восстановите карты по email или passkey.",
    "social.alreadyLinked": "К картам уже привязан другой кабинет {provider}. Отвяжите его в настройках, чтобы привязать этот.",
    "social.expired": "Вход устарел. Попробуйте ещё раз.",
    "social.failed": "Не получилось. Попробуйте ещё раз.",
    "social.home": "К моим картам",
  },
  en: {
    "social.title": "Link an account",
    "social.why": "So you don't lose your cards when you change phones",
    "social.linked": "Account linked: {provider}",
    "social.unlink": "Unlink",
    "social.manage": "Manage in settings",
    "social.restoreWith": "Restore cards with",
    "social.restored": "Your cards are restored.",
    "social.working": "Checking the sign-in…",
    "social.notLinked": "This account is not linked to any cards yet. Link it on your old phone on a card, or restore your cards by email or passkey.",
    "social.alreadyLinked": "Your cards already have another {provider} account. Unlink it in settings to link this one.",
    "social.expired": "The sign-in has expired. Please try again.",
    "social.failed": "That didn't work. Please try again.",
    "social.home": "Back to my cards",
  },
});
