import { defineMessages } from "@nextcupfree/ui";

/** App-wide strings: navigation, banners, guards, not found. */
export const appMessages = defineMessages({
  ru: {
    "nav.main": "Основная навигация",
    "nav.register": "Касса",
    "nav.setup": "Настройка",
    "nav.programs": "Программа",
    "nav.staff": "Кассиры",
    "nav.broadcasts": "Рассылки",
    "nav.operations": "Журнал",
    "nav.account": "Аккаунт",
    "update.text": "Доступно обновление — обновите страницу.",
    "update.reload": "Обновить",
    "notFound.title": "Страница не найдена",
    "notFound.home": "На главную",
    "crash.title": "Что-то пошло не так",
    "crash.reload": "Перезагрузить",
    "session.failed": "Не удалось проверить вход.",
  },
  en: {
    "nav.main": "Main navigation",
    "nav.register": "Register",
    "nav.setup": "Setup",
    "nav.programs": "Program",
    "nav.staff": "Cashiers",
    "nav.broadcasts": "Broadcasts",
    "nav.operations": "Operation log",
    "nav.account": "Account",
    "update.text": "An update is available — please reload the page.",
    "update.reload": "Reload",
    "notFound.title": "Page not found",
    "notFound.home": "Home",
    "crash.title": "Something went wrong",
    "crash.reload": "Reload",
    "session.failed": "Could not check your sign-in.",
  },
});
