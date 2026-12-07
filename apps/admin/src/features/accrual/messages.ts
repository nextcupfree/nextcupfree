import { defineMessages } from "@nextcupfree/ui";

export const accrualMessages = defineMessages({
  ru: {
    "accrual.title": "Начислить",
    "accrual.add": "Начислить {amount}",
    "accrual.done": { one: "Начислена {count} отметка", few: "Начислено {count} отметки", many: "Начислено {count} отметок", other: "Начислено {count} отметки" },
    "limit.maxPerOperation": "Не больше {allowed} за раз.",
    "limit.carryOver": "Карта заполнена: можно ещё {allowed}.",
    "limit.carryOverFull": "Карта заполнена — спишите награду.",
    "limit.cooldown": "Следующая отметка — через {minutes} мин.",
    "limit.cooldownUnknown": "Слишком рано для следующей отметки.",
    "limit.maxPerDay": "Дневной лимит: можно ещё {allowed}.",
    "limit.maxPerDayReached": "Дневной лимит исчерпан.",
  },
  en: {
    "accrual.title": "Accrue",
    "accrual.add": "Add {amount}",
    "accrual.done": { one: "{count} stamp added", other: "{count} stamps added" },
    "limit.maxPerOperation": "At most {allowed} at a time.",
    "limit.carryOver": "The card is full: {allowed} more allowed.",
    "limit.carryOverFull": "The card is full — redeem the reward.",
    "limit.cooldown": "Next stamp in {minutes} min.",
    "limit.cooldownUnknown": "Too early for the next stamp.",
    "limit.maxPerDay": "Daily limit: {allowed} more allowed.",
    "limit.maxPerDayReached": "The daily limit is reached.",
  },
});
