import { describe, expect, it } from "vitest";
import { docsProgram } from "../../test-utils.tsx";
import { hasWinBackOfferErrors, reminderErrors, reminderField, remindersForm, toReminders, winBackOfferField } from "./reminders.ts";

describe("reminders form", () => {
  it("starts with every rule off and the default days", () => {
    const form = remindersForm(undefined);
    expect(form).toEqual({
      almostThere: { on: false, days: 7 },
      rewardWaiting: { on: false, days: 3 },
      winBack: { on: false, days: 30 },
      expiring: { on: false, days: 3 },
    });
    expect(toReminders(form)).toEqual({});
  });

  it("reads the rules of a program and writes only the ones that are on", () => {
    const form = remindersForm({ almostThere: { afterDays: 5 }, winBack: { afterDays: 60 }, expiring: { beforeDays: 7 } });
    expect(form.almostThere).toEqual({ on: true, days: 5 });
    expect(form.rewardWaiting).toEqual({ on: false, days: 3 });
    expect(form.expiring).toEqual({ on: true, days: 7 });
    expect(toReminders(form)).toEqual({ almostThere: { afterDays: 5 }, winBack: { afterDays: 60 }, expiring: { beforeDays: 7 } });
  });

  it("writes only the rules of the given kinds", () => {
    const form = remindersForm({ almostThere: { afterDays: 5 }, expiring: { beforeDays: 7 } });
    expect(toReminders(form, ["rewardWaiting", "winBack"])).toEqual({});
    expect(toReminders(form, ["almostThere"])).toEqual({ almostThere: { afterDays: 5 } });
    expect(reminderErrors({ ...form, expiring: { on: true, days: 0 } }, ["almostThere"])).toEqual({});
  });

  it.each([
    ["almostThere", 0, true],
    ["almostThere", 1, false],
    ["almostThere", 90, false],
    ["rewardWaiting", 91, true],
    ["winBack", 6, true],
    ["winBack", 365, false],
    ["winBack", 366, true],
    ["winBack", undefined, true],
    ["winBack", 7.5, true],
    ["expiring", 0, true],
    ["expiring", 30, false],
    ["expiring", 31, true],
  ] as const)("checks %s = %s", (kind, days, invalid) => {
    const form = { ...remindersForm(undefined), [kind]: { on: true, days } };
    expect(reminderErrors(form)[kind] === true).toBe(invalid);
  });

  it("ignores the days of a rule that is off", () => {
    const form = { ...remindersForm(undefined), winBack: { on: false, days: undefined } };
    expect(reminderErrors(form)).toEqual({});
  });

  it("maps a refused field to its rule", () => {
    expect(reminderField("reminders.winBack.afterDays")).toBe("winBack");
    expect(reminderField("reminders.almostThere")).toBe("almostThere");
    expect(reminderField("reminders.expiring.beforeDays")).toBe("expiring");
    expect(reminderField("reminders.birthday")).toBeUndefined();
    expect(reminderField("rewards.0.cost")).toBeUndefined();
  });

  it("reads, writes and checks the bonus of the win-back rule", () => {
    const offer = { counter: "stamps", amount: 2, validDays: 5 };
    const form = remindersForm({ winBack: { afterDays: 30, offer } });
    expect(form.winBack).toEqual({ on: true, days: 30, offer });
    expect(toReminders(form)).toEqual({ winBack: { afterDays: 30, offer } });
    expect(hasWinBackOfferErrors(form, docsProgram())).toBe(false);
    const whole = { ...form, winBack: { ...form.winBack, offer: { ...offer, amount: 6 } } };
    expect(hasWinBackOfferErrors(whole, docsProgram())).toBe(true);
    expect(hasWinBackOfferErrors({ ...whole, winBack: { ...whole.winBack, on: false } }, docsProgram())).toBe(false);
    expect(winBackOfferField("reminders.winBack.offer.amount")).toBe("amount");
    expect(winBackOfferField("reminders.winBack.afterDays")).toBeUndefined();
  });
});
