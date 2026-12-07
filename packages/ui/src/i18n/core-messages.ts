import { defineMessages } from "./messages.ts";

/** Strings shared by both apps and by `ui` components. */
export const coreMessages = defineMessages({
  ru: {
    "action.save": "Сохранить",
    "action.cancel": "Отмена",
    "action.retry": "Повторить",
    "action.close": "Закрыть",
    "action.back": "Назад",
    "status.loading": "Загрузка…",
    "error.title": "Что-то пошло не так",
    "language.label": "Язык",
    "language.ru": "Русский",
    "language.en": "English",
    "error.UNAUTHENTICATED": "Нужно войти заново.",
    "error.FORBIDDEN": "Недостаточно прав для этого действия.",
    "error.NOT_FOUND": "Не найдено.",
    "error.VALIDATION_FAILED": "Проверьте введённые данные.",
    "error.INSUFFICIENT_BALANCE": "Недостаточно отметок для награды.",
    "error.LIMIT_EXCEEDED": "Превышен лимит начислений программы.",
    "error.PUSH_REQUIRED": "Гость ещё не включил уведомления — списание недоступно.",
    "error.FEATURE_NOT_IN_PLAN": "Эта функция недоступна на вашем тарифе.",
    "error.QUOTA_EXCEEDED": "Достигнут предел тарифа.",
    "error.PROTOCOL_UNSUPPORTED": "Доступно обновление — обновите страницу.",
    "error.RATE_LIMITED": "Слишком много запросов. Попробуйте чуть позже.",
    "error.NOT_IMPLEMENTED": "Функция пока недоступна.",
    "error.INTERNAL": "Ошибка сервера. Попробуйте ещё раз.",
    "error.NETWORK": "Нет связи с сервером. Проверьте интернет.",
    "error.UNKNOWN": "Неизвестная ошибка. Попробуйте ещё раз.",
    "qr.scanHint": "Наведите камеру на QR-код",
    "qr.cameraDenied": "Нет доступа к камере. Разрешите его в настройках браузера.",
    "qr.noCamera": "Камера не найдена или занята другим приложением.",
    "qr.unsupported": "Этот браузер не умеет работать с камерой.",
  },
  en: {
    "action.save": "Save",
    "action.cancel": "Cancel",
    "action.retry": "Retry",
    "action.close": "Close",
    "action.back": "Back",
    "status.loading": "Loading…",
    "error.title": "Something went wrong",
    "language.label": "Language",
    "language.ru": "Русский",
    "language.en": "English",
    "error.UNAUTHENTICATED": "Please sign in again.",
    "error.FORBIDDEN": "You are not allowed to do this.",
    "error.NOT_FOUND": "Not found.",
    "error.VALIDATION_FAILED": "Please check the entered data.",
    "error.INSUFFICIENT_BALANCE": "Not enough stamps for the reward.",
    "error.LIMIT_EXCEEDED": "The program's accrual limit is reached.",
    "error.PUSH_REQUIRED": "The guest has not turned on notifications yet, so the reward cannot be redeemed.",
    "error.FEATURE_NOT_IN_PLAN": "This feature is not available on your plan.",
    "error.QUOTA_EXCEEDED": "Your plan's limit is reached.",
    "error.PROTOCOL_UNSUPPORTED": "An update is available — please reload the page.",
    "error.RATE_LIMITED": "Too many requests. Please try again shortly.",
    "error.NOT_IMPLEMENTED": "This feature is not available yet.",
    "error.INTERNAL": "Server error. Please try again.",
    "error.NETWORK": "No connection to the server. Check your internet.",
    "error.UNKNOWN": "Unknown error. Please try again.",
    "qr.scanHint": "Point the camera at the QR code",
    "qr.cameraDenied": "No camera access. Allow it in the browser settings.",
    "qr.noCamera": "No camera found, or another app is using it.",
    "qr.unsupported": "This browser cannot use the camera.",
  },
});

export type CoreMessageKey = keyof typeof coreMessages.ru & string;

/**
 * Message key for a protocol error code (`error.code`) or `"NETWORK"` when
 * no response arrived. Unknown codes (a newer server may add some) map to a
 * generic message. Takes a plain string: `ui` does not depend on the SDK.
 */
export function errorMessageKey(code: string): CoreMessageKey {
  const key = `error.${code}`;
  return Object.hasOwn(coreMessages.ru, key) && key !== "error.title" ? (key as CoreMessageKey) : "error.UNKNOWN";
}
