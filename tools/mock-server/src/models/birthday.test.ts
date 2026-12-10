import { describe, expect, it } from "vitest";
import {
  birthdayBonusAmount,
  birthdayStatus,
  birthdayWindow,
  changeBirthday,
  checkBirthdayDate,
  earliestGreeting,
  occurrence,
  greetingTexts,
  validateBirthday,
} from "./birthday.ts";
import { locales } from "./locale.ts";

const day = 86_400_000;
const msk = "Europe/Moscow";
/** Noon in Moscow on a date. */
const noon = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 9);
const counters = { stamps: {}, points: {} };

describe("validateBirthday", () => {
  it("accepts a fixed amount on a counter or a percent", () => {
    expect(() => validateBirthday({ counters, birthday: { windowDays: 3, counter: "stamps", amount: 2 } })).not.toThrow();
    expect(() => validateBirthday({ counters, birthday: { windowDays: 0, percent: 50, greeting: false } })).not.toThrow();
    expect(() => validateBirthday({ counters })).not.toThrow();
  });

  it.each([
    ["both", { windowDays: 3, counter: "stamps", amount: 2, percent: 50 }, "birthday.amount"],
    ["neither", { windowDays: 3 }, "birthday.amount"],
    ["an unknown counter", { windowDays: 3, counter: "coins", amount: 2 }, "birthday.counter"],
    ["an amount without a counter", { windowDays: 3, amount: 2 }, "birthday.counter"],
    ["a percent with a counter", { windowDays: 3, counter: "stamps", percent: 50 }, "birthday.counter"],
  ])("refuses %s", (_name, birthday, field) => {
    expect(() => validateBirthday({ counters, birthday })).toThrow(expect.objectContaining({ code: "VALIDATION_FAILED", details: { field } }));
  });
});

describe("checkBirthdayDate", () => {
  it("allows 29 February and refuses impossible dates", () => {
    expect(() => checkBirthdayDate(2, 29)).not.toThrow();
    expect(() => checkBirthdayDate(4, 31)).toThrow(expect.objectContaining({ details: { field: "day" } }));
    expect(() => checkBirthdayDate(2, 30)).toThrow(expect.objectContaining({ details: { field: "day" } }));
    expect(() => checkBirthdayDate(13, 1)).toThrow(expect.objectContaining({ details: { field: "month" } }));
    expect(() => checkBirthdayDate(0, 1)).toThrow(expect.objectContaining({ details: { field: "month" } }));
  });
});

describe("occurrence", () => {
  it("moves 29 February to 28 February in a non-leap year", () => {
    expect(occurrence(2027, 2, 29)).toEqual({ year: 2027, month: 2, day: 28 });
    expect(occurrence(2028, 2, 29)).toEqual({ year: 2028, month: 2, day: 29 });
  });
});

describe("birthdayWindow", () => {
  it("covers windowDays before and after the birthday in local days", () => {
    const w = birthdayWindow({ month: 3, day: 16 }, 3, noon(2027, 3, 13), msk);
    expect(w).toEqual({ start: Date.UTC(2027, 2, 12, 21), end: Date.UTC(2027, 2, 19, 21) });
    expect(birthdayWindow({ month: 3, day: 16 }, 3, noon(2027, 3, 19), msk)?.start).toBe(Date.UTC(2027, 2, 12, 21));
    expect(birthdayWindow({ month: 3, day: 16 }, 3, noon(2027, 3, 20), msk)).toBeUndefined();
    expect(birthdayWindow({ month: 3, day: 16 }, 3, noon(2027, 3, 12), msk)).toBeUndefined();
  });

  it("crosses the year boundary both ways", () => {
    expect(birthdayWindow({ month: 12, day: 31 }, 3, noon(2027, 1, 2), msk)?.start).toBe(Date.UTC(2026, 11, 27, 21));
    expect(birthdayWindow({ month: 1, day: 1 }, 2, noon(2026, 12, 30), msk)?.start).toBe(Date.UTC(2026, 11, 29, 21));
  });

  it("uses 28 February for 29 February in a non-leap year", () => {
    expect(birthdayWindow({ month: 2, day: 29 }, 0, noon(2027, 2, 28), msk)).toBeDefined();
    expect(birthdayWindow({ month: 2, day: 29 }, 0, noon(2027, 3, 1), msk)).toBeUndefined();
  });

  it("judges the local date of the time zone", () => {
    // 23:30 UTC on 12 March is already 13 March in Moscow.
    expect(birthdayWindow({ month: 3, day: 13 }, 0, Date.UTC(2027, 2, 12, 23, 30), msk)).toBeDefined();
    expect(birthdayWindow({ month: 3, day: 13 }, 0, Date.UTC(2027, 2, 12, 23, 30), "UTC")).toBeUndefined();
  });
});

describe("birthdayStatus", () => {
  const start = Date.UTC(2027, 2, 12, 21);
  it("is early when the date was set less than 30 days before the window", () => {
    expect(birthdayStatus({ setAt: start - 29 * day, windowStart: start, given: false })).toBe("early");
    expect(birthdayStatus({ setAt: start - 30 * day, windowStart: start, given: false })).toBe("available");
    expect(birthdayStatus({ setAt: start - 40 * day, windowStart: start, given: true })).toBe("given");
  });
});

describe("changeBirthday", () => {
  const now = noon(2027, 3, 1);
  it("sets a first date and keeps the same date as it is", () => {
    expect(changeBirthday({ next: { month: 3, day: 16 }, now })).toBe("set");
    expect(changeBirthday({ current: { month: 3, day: 16 }, setAt: now - day, next: { month: 3, day: 16 }, now })).toBe("unchanged");
  });

  it("refuses another date for 365 days after the last change, even after a deletion", () => {
    const err = (() => {
      try {
        changeBirthday({ current: { month: 3, day: 16 }, setAt: now - day, next: { month: 4, day: 1 }, now });
      } catch (e) {
        return e;
      }
      return undefined;
    })();
    expect(err).toMatchObject({ code: "LIMIT_EXCEEDED", details: { limit: "birthday", retryAfterSeconds: 364 * 86_400 } });
    expect(() => changeBirthday({ setAt: now - day, next: { month: 4, day: 1 }, now })).toThrow(expect.objectContaining({ code: "LIMIT_EXCEEDED" }));
    expect(changeBirthday({ current: { month: 3, day: 16 }, setAt: now - 365 * day, next: { month: 4, day: 1 }, now })).toBe("changed");
  });
});

describe("birthdayBonusAmount", () => {
  it("is the fixed amount on its counter or a percent of the accrual on the accrual's counter", () => {
    expect(birthdayBonusAmount({ windowDays: 3, counter: "points", amount: 300 }, { amount: 5, counter: "stamps" })).toEqual({ counter: "points", amount: 300 });
    expect(birthdayBonusAmount({ windowDays: 3, percent: 50 }, { amount: 3, counter: "stamps" })).toEqual({ counter: "stamps", amount: 1 });
    expect(birthdayBonusAmount({ windowDays: 3, percent: 50 }, { amount: 1, counter: "stamps" })).toEqual({ counter: "stamps", amount: 0 });
  });
});

describe("earliestGreeting", () => {
  it("picks the program whose window starts first among those with the greeting on", () => {
    const programs = [
      { id: "p1", birthday: { windowDays: 2, percent: 10 } },
      { id: "p2", birthday: { windowDays: 7, percent: 10 } },
      { id: "p3", birthday: { windowDays: 14, percent: 10, greeting: false } },
      { id: "p4" },
    ];
    expect(earliestGreeting(programs)?.id).toBe("p2");
    expect(earliestGreeting([programs[2]!, programs[3]!])).toBeUndefined();
  });
});

describe("greetingTexts", () => {
  it.each([
    ["a fixed amount", { windowDays: 3, counter: "stamps", amount: 2 }, "+2"],
    ["a percent", { windowDays: 3, percent: 10 }, "10"],
  ] as const)("greets with %s in every locale", (_name, config, gift) => {
    const ru = greetingTexts("ru", "Кофейня Q", config);
    for (const locale of locales) {
      const t = greetingTexts(locale, "Кофейня Q", config);
      expect(t.title, locale).toContain("Кофейня Q");
      expect(t.body.trim(), locale).not.toBe("");
      expect(t.body, locale).toContain(gift);
      if (locale !== "ru") {
        expect(t.title, locale).not.toBe(ru.title);
        expect(t.body, locale).not.toBe(ru.body);
      }
    }
  });
});
