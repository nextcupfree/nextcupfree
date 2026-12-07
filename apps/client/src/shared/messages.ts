import { defineMessages } from "@nextcupfree/ui";

/** Strings of shared app components (Guest code). */
export const sharedMessages = defineMessages({
  ru: {
    "guestCode.show": "Показать мой код",
    "guestCode.hide": "Скрыть код",
    "guestCode.label": "Код гостя для кассира",
    "guestCode.hint": "Покажите кассиру, если он не видит ваш скан. Код обновится через {seconds} с.",
  },
  en: {
    "guestCode.show": "Show my code",
    "guestCode.hide": "Hide the code",
    "guestCode.label": "Guest code for the cashier",
    "guestCode.hint": "Show it to the cashier if they cannot see your scan. The code refreshes in {seconds} s.",
  },
});
