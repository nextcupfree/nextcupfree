import { describe, expect, it } from "vitest";
import { locales } from "./locale.ts";
import { balanceOccasions, expiringTexts, occasionKind, occasionStage, reminderTexts, validateReminders, winBackDays } from "./reminder.ts";

const day = 86400_000;

describe("occasionKind", () => {
  const rewards = (...costs: number[]) => costs.map((cost) => ({ id: `r${cost}`, counter: "stamps", cost }));

  it.each([
    { balance: 0, costs: [6], kind: undefined },
    { balance: 4, costs: [6], kind: undefined },
    { balance: 5, costs: [6], kind: "almostThere" },
    { balance: 6, costs: [6], kind: "rewardWaiting" },
    { balance: 9, costs: [6, 10], kind: "rewardWaiting" },
    { balance: 2, costs: [3, 6], kind: "almostThere" },
    { balance: 5, costs: [3, 6], kind: "rewardWaiting" },
    { balance: 5, costs: [], kind: undefined },
  ])("balance $balance with rewards $costs → $kind", ({ balance, costs, kind }) => {
    expect(occasionKind(rewards(...costs), "stamps", balance)).toBe(kind);
  });

  it("ignores rewards of other counters", () => {
    expect(occasionKind([{ id: "p", counter: "points", cost: 6 }], "stamps", 5)).toBeUndefined();
  });
});

describe("balanceOccasions", () => {
  const program = {
    rewards: [
      { id: "coffee", counter: "stamps", cost: 6 },
      { id: "cake", counter: "cakes", cost: 3 },
    ],
    reminders: { almostThere: { afterDays: 7 } },
  };

  it("returns occasions of enabled rules with the time of the last balance change", () => {
    const occasions = balanceOccasions(program, { stamps: 5, cakes: 3 }, { stamps: 1000, cakes: 2000 });
    expect(occasions).toEqual([{ kind: "almostThere", counter: "stamps", at: 1000, afterDays: 7 }]);
  });

  it("returns nothing without reminders or without a change time", () => {
    expect(balanceOccasions({ rewards: program.rewards }, { stamps: 5 }, { stamps: 1000 })).toEqual([]);
    expect(balanceOccasions(program, { stamps: 5 }, {})).toEqual([]);
  });

  it("prefers rewardWaiting when the balance covers a reward", () => {
    const both = { rewards: [{ id: "a", counter: "stamps", cost: 6 }, { id: "b", counter: "stamps", cost: 10 }], reminders: { almostThere: { afterDays: 3 }, rewardWaiting: { afterDays: 3 } } };
    expect(balanceOccasions(both, { stamps: 9 }, { stamps: 1 })).toEqual([{ kind: "rewardWaiting", counter: "stamps", at: 1, afterDays: 3 }]);
  });
});

describe("occasionStage", () => {
  const at = 10 * day;

  it("waits until afterDays have passed, is due for 30 more days, then stale", () => {
    expect(occasionStage(at, 7, at + 7 * day - 1)).toBe("waiting");
    expect(occasionStage(at, 7, at + 7 * day)).toBe("due");
    expect(occasionStage(at, 7, at + 37 * day - 1)).toBe("due");
    expect(occasionStage(at, 7, at + 37 * day)).toBe("stale");
  });
});

describe("winBackDays", () => {
  it("takes the smallest afterDays of active programs", () => {
    expect(
      winBackDays([
        { active: true, reminders: { winBack: { afterDays: 30 } } },
        { active: true, reminders: { winBack: { afterDays: 14 } } },
        { active: false, reminders: { winBack: { afterDays: 7 } } },
        { active: true, reminders: { almostThere: { afterDays: 7 } } },
        { active: true },
      ]),
    ).toBe(14);
  });

  it("is undefined when no active program has winBack", () => {
    expect(winBackDays([{ active: false, reminders: { winBack: { afterDays: 30 } } }])).toBeUndefined();
  });
});

describe("validateReminders", () => {
  it("accepts rules inside the ranges and an empty block", () => {
    expect(() => validateReminders({ almostThere: { afterDays: 1 }, rewardWaiting: { afterDays: 90 }, winBack: { afterDays: 365 } })).not.toThrow();
    expect(() => validateReminders({})).not.toThrow();
    expect(() => validateReminders(undefined)).not.toThrow();
  });

  it.each([
    { reminders: { almostThere: { afterDays: 0 } }, field: "reminders.almostThere.afterDays" },
    { reminders: { rewardWaiting: { afterDays: 91 } }, field: "reminders.rewardWaiting.afterDays" },
    { reminders: { winBack: { afterDays: 6 } }, field: "reminders.winBack.afterDays" },
    { reminders: { winBack: { afterDays: 366 } }, field: "reminders.winBack.afterDays" },
    { reminders: { winBack: { afterDays: 7.5 } }, field: "reminders.winBack.afterDays" },
  ])("refuses $field", ({ reminders, field }) => {
    expect(() => validateReminders(reminders, "program.")).toThrow(
      expect.objectContaining({ code: "VALIDATION_FAILED", details: { field: `program.${field}` } }),
    );
  });
});

describe("reminder texts", () => {
  const business = "Кофейня Q";

  it.each(["almostThere", "rewardWaiting", "winBack"] as const)("writes %s in every locale", (rule) => {
    const ru = reminderTexts(rule, "ru", business, "Капучино");
    for (const locale of locales) {
      const t = reminderTexts(rule, locale, business, "Капучино");
      expect(t.title.trim(), locale).not.toBe("");
      expect(t.body.trim(), locale).not.toBe("");
      expect(t.title, locale).toContain(business);
      if (rule !== "winBack") expect(t.body, locale).toContain("Капучино");
      if (locale !== "ru") {
        expect(t.title, locale).not.toBe(ru.title);
        expect(t.body, locale).not.toBe(ru.body);
      }
    }
  });

  it("names a reward in the locale when the Reward has no title", () => {
    const words = locales.map((l) => reminderTexts("almostThere", l, "B").body);
    expect(new Set(words).size).toBe(locales.length);
  });

  it("writes expiring with the balance and the local date in every locale", () => {
    // 15 December 2026, 23:30 UTC = 16 December in Almaty (UTC+5).
    const at = Date.UTC(2026, 11, 15, 23, 30);
    const months: Record<(typeof locales)[number], RegExp> = { ru: /16 декабря/, en: /16 December/, kk: /16 желтоқсан/, uz: /16-dekabr/, de: /16\. Dezember/ };
    const ru = expiringTexts("ru", business, 12, at, "Asia/Almaty");
    for (const locale of locales) {
      const t = expiringTexts(locale, business, 12, at, "Asia/Almaty");
      expect(t.title, locale).toContain(business);
      expect(t.body, locale).toContain("12");
      expect(t.body, locale).toMatch(months[locale]);
      if (locale !== "ru") {
        expect(t.title, locale).not.toBe(ru.title);
        expect(t.body, locale).not.toBe(ru.body);
      }
    }
  });
});
