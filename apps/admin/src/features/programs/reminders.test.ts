import { describe, expect, it } from "vitest";
import { reminderErrors, reminderField, remindersForm, toReminders } from "./reminders.ts";

describe("reminders form", () => {
  it("starts with every rule off and the default days", () => {
    const form = remindersForm(undefined);
    expect(form).toEqual({
      almostThere: { on: false, afterDays: 7 },
      rewardWaiting: { on: false, afterDays: 3 },
      winBack: { on: false, afterDays: 30 },
    });
    expect(toReminders(form)).toEqual({});
  });

  it("reads the rules of a program and writes only the ones that are on", () => {
    const form = remindersForm({ almostThere: { afterDays: 5 }, winBack: { afterDays: 60 } });
    expect(form.almostThere).toEqual({ on: true, afterDays: 5 });
    expect(form.rewardWaiting).toEqual({ on: false, afterDays: 3 });
    expect(toReminders(form)).toEqual({ almostThere: { afterDays: 5 }, winBack: { afterDays: 60 } });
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
  ] as const)("checks %s = %s", (kind, afterDays, invalid) => {
    const form = { ...remindersForm(undefined), [kind]: { on: true, afterDays } };
    expect(reminderErrors(form)[kind] === true).toBe(invalid);
  });

  it("ignores the days of a rule that is off", () => {
    const form = { ...remindersForm(undefined), winBack: { on: false, afterDays: undefined } };
    expect(reminderErrors(form)).toEqual({});
  });

  it("maps a refused field to its rule", () => {
    expect(reminderField("reminders.winBack.afterDays")).toBe("winBack");
    expect(reminderField("reminders.almostThere")).toBe("almostThere");
    expect(reminderField("reminders.birthday")).toBeUndefined();
    expect(reminderField("rewards.0.cost")).toBeUndefined();
  });
});
