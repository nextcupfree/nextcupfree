import { defineMessages } from "@nextcupfree/ui";

/** Strings used by several slices (Guest code, the way to the QR scanner). */
export const sharedMessages = defineMessages({
  ru: {
    "scan.open": "Сканировать QR-код",
    "guestCode.show": "Показать мой код",
    "guestCode.hide": "Скрыть код",
    "guestCode.label": "Код гостя для кассира",
    "guestCode.hint": "Покажите кассиру, если он не видит ваш скан. Код обновится через {seconds} с.",
  },
  en: {
    "scan.open": "Scan a QR code",
    "guestCode.show": "Show my code",
    "guestCode.hide": "Hide the code",
    "guestCode.label": "Guest code for the cashier",
    "guestCode.hint": "Show it to the cashier if they cannot see your scan. The code refreshes in {seconds} s.",
  },
  kk: {
    "scan.open": "QR-кодты сканерлеу",
    "guestCode.show": "Менің кодымды көрсету",
    "guestCode.hide": "Кодты жасыру",
    "guestCode.label": "Кассирге арналған қонақ коды",
    "guestCode.hint": "Кассир сканеріңізді көрмесе, оған көрсетіңіз. Код {seconds} с кейін жаңарады.",
  },
  uz: {
    "scan.open": "QR kodni skanerlash",
    "guestCode.show": "Kodimni koʻrsatish",
    "guestCode.hide": "Kodni yashirish",
    "guestCode.label": "Kassir uchun mehmon kodi",
    "guestCode.hint": "Agar kassir skaneringizni koʻrmasa, unga koʻrsating. Kod {seconds} s dan keyin yangilanadi.",
  },
  de: {
    "scan.open": "QR-Code scannen",
    "guestCode.show": "Meinen Code zeigen",
    "guestCode.hide": "Code ausblenden",
    "guestCode.label": "Gastcode für die Kasse",
    "guestCode.hint": "Zeigen Sie ihn an der Kasse, falls Ihr Scan dort nicht ankommt. Der Code wird in {seconds} s erneuert.",
  },
});
