import { describe, expect, it } from "vitest";
import { datasetFields } from "./fields.ts";
import { reportsMessages } from "./messages.ts";

const values = (dataset: keyof typeof datasetFields, name: string) => datasetFields[dataset].find((f) => f.name === name)?.values;

describe("report builder fields", () => {
  it("offers every Operation kind of the protocol", () => {
    expect(values("operations", "kind")).toEqual(["accrual", "welcome", "redemption", "adjustment", "import", "expiry", "referral", "tier", "happyHour", "birthday", "survey", "partner", "offer", "bagCode"]);
  });

  it("offers every notification kind of the protocol", () => {
    expect(values("notifications", "kind")).toEqual([
      "redemption.confirm",
      "broadcast",
      "reminder.almostThere",
      "reminder.rewardWaiting",
      "reminder.winBack",
      "reminder.expiring",
      "referral.rewarded",
      "reminder.birthday",
      "pack.used",
    ]);
  });

  it("offers every Pack entry kind of the protocol", () => {
    expect(values("packEntries", "kind")).toEqual(["sale", "use", "undo", "refund", "forfeit"]);
  });

  it("offers every Feedback reason of the protocol", () => {
    expect(values("feedbackReasons", "reason")).toEqual(["taste", "service", "speed", "cleanliness", "atmosphere", "price"]);
    expect(reportsMessages.ru["value.service"]).toBe("Обслуживание");
  });

  it("names every enum value in both languages", () => {
    for (const fields of Object.values(datasetFields)) {
      for (const field of fields) {
        for (const value of field.values ?? []) {
          expect(reportsMessages.ru).toHaveProperty([`value.${value}`]);
          expect(reportsMessages.en).toHaveProperty([`value.${value}`]);
        }
      }
    }
    expect(reportsMessages.ru["value.tier"]).toBe("Бонус уровня");
    expect(reportsMessages.ru["value.referral"]).toBe("За друга");
    expect(reportsMessages.ru["value.expiry"]).toBe("Сгорание");
    expect(reportsMessages.ru["value.happyHour"]).toBe("Счастливые часы");
    expect(reportsMessages.ru["value.survey"]).toBe("Награда за опрос");
    expect(reportsMessages.en["value.partner"]).toBe("Partner bonus");
    expect(reportsMessages.ru["value.birthday"]).toBe("Подарок ко дню рождения");
    expect(reportsMessages.ru["value.reminder.birthday"]).toBe("Поздравление с днём рождения");
  });
});
