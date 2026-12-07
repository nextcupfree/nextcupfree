import { defineMessages } from "@nextcupfree/ui";

export const guestCodeMessages = defineMessages({
  ru: {
    "guestCode.open": "Код гостя",
    "guestCode.title": "Найти клиента по коду гостя",
    "guestCode.hint": "Попросите гостя нажать «Показать мой код» на его карте и наведите камеру на QR-код.",
    "guestCode.manual": "Или введите код вручную",
    "guestCode.find": "Найти",
    "guestCode.close": "Закрыть",
    "guestCode.notFound": "Код не найден или устарел — попросите гостя обновить код.",
    "guestCode.camera": "Камера недоступна — введите код вручную.",
    "guestCode.required": "Введите код.",
  },
  en: {
    "guestCode.open": "Guest code",
    "guestCode.title": "Find a customer by Guest code",
    "guestCode.hint": "Ask the guest to tap “Show my code” on their card and point the camera at the QR code.",
    "guestCode.manual": "Or enter the code by hand",
    "guestCode.find": "Find",
    "guestCode.close": "Close",
    "guestCode.notFound": "Code not found or expired — ask the guest to refresh it.",
    "guestCode.camera": "The camera is not available — enter the code by hand.",
    "guestCode.required": "Enter the code.",
  },
});
