import { defineMessages } from "@nextcupfree/ui";

export const scanMessages = defineMessages({
  ru: {
    "scan.loading": "Открываем вашу карту…",
    "scan.notFound": "Этот QR-код не активен. Попросите кассира проверить его.",
    "scan.rateLimited": "Слишком много сканов подряд. Подождите минуту и отсканируйте ещё раз.",
    "scan.home": "К моим картам",
  },
  en: {
    "scan.loading": "Opening your card…",
    "scan.notFound": "This QR code is not active. Please ask the cashier to check it.",
    "scan.rateLimited": "Too many scans in a row. Wait a minute and scan again.",
    "scan.home": "Back to my cards",
  },
});
