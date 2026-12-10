import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { activeWindow, formatDays, HappyHoursLine } from "./HappyHoursLine.tsx";
import { protocolExampleProgram, renderWithI18n } from "./test-utils.tsx";
import type { HappyHoursLike, ProgramLike } from "./types.ts";

const weekdays: HappyHoursLike = { windows: [{ days: [1, 2, 3, 4, 5], from: "15:00", to: "17:00", bonusPercent: 100 }], timeZone: "Europe/Moscow" };
const program = (happyHours?: HappyHoursLike): ProgramLike => ({ ...protocolExampleProgram(), ...(happyHours ? { happyHours } : {}) });
// Wednesday 2027-03-17, 16:30 in Moscow (UTC+3).
const wednesday1630 = Date.UTC(2027, 2, 17, 13, 30);
const saturday1630 = Date.UTC(2027, 2, 20, 13, 30);

describe("formatDays", () => {
  it("groups consecutive days into ranges", () => {
    expect(formatDays([1, 2, 3, 4, 5], "ru")).toBe("Пн–Пт");
    expect(formatDays([6, 7], "ru")).toBe("Сб, Вс");
    expect(formatDays([1, 3, 4, 5, 7], "ru")).toBe("Пн, Ср–Пт, Вс");
    expect(formatDays([1, 2, 3, 4, 5, 6, 7], "ru")).toBe("Каждый день");
    expect(formatDays([5, 1, 2], "en")).toBe("Mon, Tue, Fri");
    expect(formatDays([1, 2, 3, 4, 5, 6, 7], "en")).toBe("Every day");
  });
});

describe("activeWindow", () => {
  it("picks the window of the local time in the program time zone, the largest bonus on overlap", () => {
    expect(activeWindow(program(weekdays), wednesday1630)?.bonusPercent).toBe(100);
    expect(activeWindow(program(weekdays), saturday1630)).toBeUndefined();
    // 17:00 is the end: exclusive.
    expect(activeWindow(program(weekdays), Date.UTC(2027, 2, 17, 14, 0))).toBeUndefined();
    expect(activeWindow(program(weekdays), Date.UTC(2027, 2, 17, 12, 0))?.bonusPercent).toBe(100);
    const overlap: HappyHoursLike = { windows: [...weekdays.windows, { days: [3], from: "16:00", to: "24:00", bonusPercent: 200 }], timeZone: "Europe/Moscow" };
    expect(activeWindow(program(overlap), wednesday1630)?.bonusPercent).toBe(200);
    expect(activeWindow(program(), wednesday1630)).toBeUndefined();
  });

  it("an explicit time zone wins; without one, Moscow", () => {
    const { timeZone: _, ...noZone } = weekdays;
    expect(activeWindow(program(noZone), wednesday1630)?.bonusPercent).toBe(100);
    // 16:30 in Moscow is 22:30 in Novosibirsk (UTC+7): outside.
    expect(activeWindow(program({ ...weekdays, timeZone: "Asia/Novosibirsk" }), wednesday1630)).toBeUndefined();
    expect(activeWindow(program(weekdays), wednesday1630, "Asia/Novosibirsk")).toBeUndefined();
  });
});

describe("HappyHoursLine", () => {
  it("shows the schedule and the current window (RU)", () => {
    renderWithI18n(<HappyHoursLine program={program(weekdays)} now={wednesday1630} />, "ru");
    expect(screen.getByText("Пн–Пт 15:00–17:00 · +100 %")).toBeTruthy();
    expect(screen.getByText("Сейчас счастливые часы: +100 % до 17:00")).toBeTruthy();
  });

  it("outside a window only the schedule; every window on its own line", () => {
    const two: HappyHoursLike = { windows: [...weekdays.windows, { days: [6, 7], from: "10:00", to: "24:00", bonusPercent: 50 }], timeZone: "Europe/Moscow" };
    renderWithI18n(<HappyHoursLine program={program(two)} now={Date.UTC(2027, 2, 17, 6, 0)} />, "ru");
    expect(screen.getByText("Пн–Пт 15:00–17:00 · +100 %")).toBeTruthy();
    expect(screen.getByText("Сб, Вс 10:00–24:00 · +50 %")).toBeTruthy();
    expect(screen.queryByText(/Сейчас/)).toBeNull();
  });

  it("English strings", () => {
    renderWithI18n(<HappyHoursLine program={program(weekdays)} now={wednesday1630} />, "en");
    expect(screen.getByText("Mon–Fri 15:00–17:00 · +100%")).toBeTruthy();
    expect(screen.getByText("Happy hours now: +100% until 17:00")).toBeTruthy();
  });

  it("nothing without happy hours", () => {
    const { container } = renderWithI18n(<HappyHoursLine program={program()} now={wednesday1630} />, "ru");
    expect(container.textContent).toBe("");
  });
});
