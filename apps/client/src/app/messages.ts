import { defineMessages } from "@nextcupfree/ui";

/** App-wide strings: navigation, footer, banners, not found. */
export const appMessages = defineMessages({
  ru: {
    "nav.myCards": "Мои карты",
    "nav.settings": "Настройки",
    "nav.main": "Основная навигация",
    "footer.privacy": "Политика конфиденциальности",
    "update.text": "Доступно обновление — обновите страницу.",
    "update.reload": "Обновить",
    "notFound.title": "Страница не найдена",
    "notFound.home": "К моим картам",
    "crash.title": "Что-то пошло не так",
    "crash.reload": "Перезагрузить",
  },
  en: {
    "nav.myCards": "My cards",
    "nav.settings": "Settings",
    "nav.main": "Main navigation",
    "footer.privacy": "Privacy policy",
    "update.text": "An update is available — please reload the page.",
    "update.reload": "Reload",
    "notFound.title": "Page not found",
    "notFound.home": "Back to my cards",
    "crash.title": "Something went wrong",
    "crash.reload": "Reload",
  },
});
