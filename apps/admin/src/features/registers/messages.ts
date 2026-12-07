import { defineMessages } from "@nextcupfree/ui";

export const registersMessages = defineMessages({
  ru: {
    "registers.title": "Выберите кассу",
    "registers.hint": "Устройство запомнит кассу и после входа сразу откроет её страницу.",
    "registers.emptyOwner": "Пока нет ни одной кассы.",
    "registers.emptyOwnerLink": "Создайте точку и кассу",
    "registers.emptyCashier": "Нет доступных касс — обратитесь к владельцу.",
    "registers.noLocation": "Без точки",
  },
  en: {
    "registers.title": "Choose a register",
    "registers.hint": "This device will remember the register and open it right after sign-in.",
    "registers.emptyOwner": "There are no registers yet.",
    "registers.emptyOwnerLink": "Create a location and a register",
    "registers.emptyCashier": "No registers are available to you — ask the owner.",
    "registers.noLocation": "No location",
  },
});
