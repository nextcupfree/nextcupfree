import { describe, expect, it } from "vitest";
import { happyHourBonus, matchWindow, minutesOf, validateHappyHours } from "./happy-hours.ts";

const window = (from: string, to: string, bonusPercent = 100, days = [1, 2, 3, 4, 5]) => ({ days, from, to, bonusPercent });

describe("validateHappyHours", () => {
  it("accepts windows up to the end of the day and no block", () => {
    expect(() => validateHappyHours({ happyHours: { windows: [window("15:00", "17:00"), window("22:00", "24:00")] } })).not.toThrow();
    expect(() => validateHappyHours({})).not.toThrow();
  });

  it.each([
    ["an end before the start", [window("10:00", "12:00"), window("17:00", "15:00")], "happyHours.windows.1.to"],
    ["an empty window", [window("10:00", "10:00")], "happyHours.windows.0.to"],
    ["a repeated day", [window("10:00", "12:00", 50, [1, 1])], "happyHours.windows.0.days"],
  ])("refuses %s", (_name, windows, field) => {
    expect(() => validateHappyHours({ happyHours: { windows } })).toThrow(expect.objectContaining({ code: "VALIDATION_FAILED", details: { field } }));
  });

  it("prefixes the field for nested configs", () => {
    expect(() => validateHappyHours({ happyHours: { windows: [window("12:00", "11:00")] } }, "program.")).toThrow(
      expect.objectContaining({ details: { field: "program.happyHours.windows.0.to" } }),
    );
  });
});

describe("matchWindow", () => {
  const windows = [window("12:00", "18:00", 50), window("14:00", "16:00", 200), window("00:00", "24:00", 30, [7])];

  it("includes the start and excludes the end", () => {
    expect(matchWindow(windows, 1, minutesOf("12:00"))?.bonusPercent).toBe(50);
    expect(matchWindow(windows, 1, minutesOf("18:00"))).toBeUndefined();
    expect(matchWindow(windows, 1, minutesOf("11:59"))).toBeUndefined();
  });

  it("gives the largest percent of overlapping windows", () => {
    expect(matchWindow(windows, 2, minutesOf("15:00"))?.bonusPercent).toBe(200);
  });

  it("checks the weekday and the end of the day", () => {
    expect(matchWindow(windows, 6, minutesOf("15:00"))).toBeUndefined();
    expect(matchWindow(windows, 7, 24 * 60 - 1)?.bonusPercent).toBe(30);
  });
});

describe("happyHourBonus", () => {
  it("rounds down", () => {
    expect(happyHourBonus(1, 50)).toBe(0);
    expect(happyHourBonus(3, 50)).toBe(1);
    expect(happyHourBonus(2, 200)).toBe(4);
  });
});
