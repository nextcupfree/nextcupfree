import { defineMessages } from "@nextcupfree/ui";

export const myCardsMessages = defineMessages({
  ru: {
    "myCards.title": "Мои карты",
    "myCards.empty": "Здесь появятся ваши карты. Отсканируйте QR-код на кассе.",
    "myCards.scan": "Сканировать QR-код",
    "myCards.restore": "Восстановить карты",
    "myCards.pushReady": "Уведомления включены",
    "myCards.saveNudge": "Сохраните карты: если браузер очистит данные, баланс можно будет вернуть только с passkey или email.",
    "myCards.saveLink": "Сохранить карты",
    "myCards.claiming": "Переносим ваши карты…",
    "myCards.deleted": "Данные удалены.",
    "myCards.claimFailed": "Ссылка установки устарела. Отсканируйте код кассы ещё раз из приложения.",
  },
  en: {
    "myCards.title": "My cards",
    "myCards.empty": "Your cards will appear here. Scan the QR code at the register.",
    "myCards.scan": "Scan a QR code",
    "myCards.restore": "Restore my cards",
    "myCards.pushReady": "Notifications on",
    "myCards.saveNudge": "Save your cards: if the browser clears its data, your balance can only be restored with a passkey or email.",
    "myCards.saveLink": "Save my cards",
    "myCards.claiming": "Moving your cards…",
    "myCards.deleted": "Your data has been deleted.",
    "myCards.claimFailed": "The install link has expired. Scan the register code again from the app.",
  },
});
