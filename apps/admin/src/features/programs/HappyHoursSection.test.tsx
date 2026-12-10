import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test-utils.tsx";
import { happyHoursErrors, happyHoursField, happyHoursForm, maxWindows, toHappyHours, type HappyHoursForm } from "./happy-hours.ts";
import { HappyHoursSection } from "./HappyHoursSection.tsx";

function Echo({ onChange = () => {}, initial = happyHoursForm(undefined), locked = false, refused }: { onChange?: (f: HappyHoursForm) => void; initial?: HappyHoursForm; locked?: boolean; refused?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <HappyHoursSection
      value={value}
      locked={locked}
      refused={refused}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)?.[0] as HappyHoursForm;
const win = (n: number) => screen.getByRole("group", { name: `Window ${n}` });
const saved = { windows: [{ days: [1, 2, 3, 4, 5], from: "15:00", to: "17:00", bonusPercent: 100 }, { days: [6, 7], from: "10:00", to: "24:00", bonusPercent: 50 }] };

describe("happy hours form", () => {
  it("starts off; round-trips a saved block; ignores the guest-only time zone", () => {
    expect(toHappyHours(happyHoursForm(undefined))).toBeNull();
    expect(toHappyHours(happyHoursForm(saved))).toEqual(saved);
    expect(toHappyHours(happyHoursForm({ ...saved, timeZone: "Europe/Moscow" }))).toEqual(saved);
  });

  it("checks days, the order of the times and the bonus range", () => {
    const form = happyHoursForm({ windows: [{ days: [], from: "17:00", to: "15:00", bonusPercent: 0 }] });
    expect(happyHoursErrors(form)).toEqual([{ days: "required", to: "order", bonusPercent: "range" }]);
    expect(happyHoursErrors(happyHoursForm(saved))).toEqual([{}, {}]);
    expect(happyHoursErrors({ ...happyHoursForm(saved), on: false })).toEqual([]);
  });

  it("maps refused paths to a window field", () => {
    expect(happyHoursField("happyHours.windows.1.to")).toBe("windows.1.to");
    expect(happyHoursField("happyHours.windows.0.days")).toBe("windows.0.days");
    expect(happyHoursField("happyHours.windows")).toBe("windows");
    expect(happyHoursField("tiers.basis")).toBeUndefined();
  });
});

describe("HappyHoursSection", () => {
  it("turns on with one weekday window and edits days, times and the bonus", async () => {
    const onChange = vi.fn();
    renderWithProviders(<Echo onChange={onChange} />);
    await userEvent.click(screen.getByRole("switch", { name: "Bonus at chosen hours" }));
    expect(toHappyHours(last(onChange))).toEqual({ windows: [{ days: [1, 2, 3, 4, 5], from: "15:00", to: "17:00", bonusPercent: 100 }] });
    const saturday = within(win(1)).getByRole("button", { name: "Sat" });
    expect(saturday.getAttribute("aria-pressed")).toBe("false");
    await userEvent.click(saturday);
    expect(saturday.getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(within(win(1)).getByRole("checkbox", { name: "Until 24:00" }));
    const bonus = within(win(1)).getByLabelText("Bonus, %");
    await userEvent.clear(bonus);
    await userEvent.type(bonus, "50");
    expect(toHappyHours(last(onChange))).toEqual({ windows: [{ days: [1, 2, 3, 4, 5, 6], from: "15:00", to: "24:00", bonusPercent: 50 }] });
  });

  it("adds up to 10 windows and removes them", async () => {
    renderWithProviders(<Echo initial={happyHoursForm(saved)} />);
    await userEvent.click(screen.getByRole("button", { name: "Remove window 2" }));
    expect(screen.queryByRole("group", { name: "Window 2" })).toBeNull();
    const add = screen.getByRole("button", { name: "Add window" }) as HTMLButtonElement;
    for (let i = 1; i < maxWindows; i++) await userEvent.click(add);
    expect(screen.getAllByRole("group", { name: /^Window \d+$/ })).toHaveLength(maxWindows);
    expect(add.disabled).toBe(true);
  });

  it("hints when the window ends before it starts", async () => {
    renderWithProviders(<Echo initial={happyHoursForm({ windows: [{ days: [1], from: "17:00", to: "15:00", bonusPercent: 100 }] })} />);
    expect(within(win(1)).getByText("The end must be after the start. Split a window over midnight in two.")).toBeTruthy();
  });

  it("marks the field the server refused", () => {
    renderWithProviders(<Echo initial={happyHoursForm(saved)} refused="windows.1.bonusPercent" />);
    expect(within(win(2)).getByLabelText("Bonus, %").getAttribute("aria-invalid")).toBe("true");
    expect(within(win(1)).getByLabelText("Bonus, %").getAttribute("aria-invalid")).not.toBe("true");
  });

  it("is read-only when locked", () => {
    renderWithProviders(<Echo initial={happyHoursForm(saved)} locked />);
    expect((screen.getByRole("switch", { name: "Bonus at chosen hours" }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(win(1)).getByRole("button", { name: "Mon" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("Russian labels", async () => {
    renderWithProviders(<Echo initial={happyHoursForm(saved)} />, { locale: "ru" });
    expect(screen.getByRole("group", { name: "Счастливые часы" })).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Окно 1" })).getByRole("button", { name: "Пн" })).toBeTruthy();
  });
});
