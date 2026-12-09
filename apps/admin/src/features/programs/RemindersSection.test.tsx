import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test-utils.tsx";
import { remindersForm, type ReminderForm } from "./reminders.ts";
import { RemindersSection } from "./RemindersSection.tsx";

/** Echoes the form back, like the editor. */
function Echo({ onChange = () => {}, initial = remindersForm(undefined) }: { onChange?: (f: ReminderForm) => void; initial?: ReminderForm }) {
  const [value, setValue] = useState(initial);
  return (
    <RemindersSection
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

/** Coerces an emptied days field to the smallest allowed value. */
function Clamping({ onChange }: { onChange: (f: ReminderForm) => void }) {
  const [value, setValue] = useState(() => ({ ...remindersForm(undefined), winBack: { on: true, afterDays: 30 } }));
  return (
    <RemindersSection
      value={value}
      onChange={(next) => {
        const days = next.winBack.afterDays;
        const fixed = { ...next, winBack: { ...next.winBack, afterDays: days === undefined ? 7 : days } };
        setValue(fixed);
        onChange(fixed);
      }}
    />
  );
}

const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)?.[0] as ReminderForm;

describe("RemindersSection", () => {
  it("explains that Reminders are advertising", () => {
    renderWithProviders(<Echo />);
    expect(screen.getByText(/only to guests who agreed to news/)).toBeTruthy();
    expect(screen.getByText(/not at night/)).toBeTruthy();
    expect(screen.getByText(/weekly limit/)).toBeTruthy();
  });

  it("shows the days of a rule only while it is on, with its default", async () => {
    const onChange = vi.fn();
    renderWithProviders(<Echo onChange={onChange} />);
    expect(screen.queryByLabelText("“We miss you” after, days")).toBeNull();
    await userEvent.click(screen.getByRole("switch", { name: "We miss you" }));
    expect((screen.getByLabelText("“We miss you” after, days") as HTMLInputElement).value).toBe("30");
    expect(last(onChange).winBack).toEqual({ on: true, afterDays: 30 });
    await userEvent.click(screen.getByRole("switch", { name: "One stamp left" }));
    expect((screen.getByLabelText("“One stamp left” after, days") as HTMLInputElement).value).toBe("7");
    await userEvent.click(screen.getByRole("switch", { name: "Reward is waiting" }));
    expect((screen.getByLabelText("“Reward is waiting” after, days") as HTMLInputElement).value).toBe("3");
  });

  it("edits the days and marks a value out of range", async () => {
    const onChange = vi.fn();
    renderWithProviders(<Echo onChange={onChange} initial={{ ...remindersForm(undefined), winBack: { on: true, afterDays: 30 } }} />);
    const days = screen.getByLabelText("“We miss you” after, days") as HTMLInputElement;
    await userEvent.clear(days);
    expect(days.value).toBe("");
    expect(last(onChange).winBack.afterDays).toBeUndefined();
    await userEvent.type(days, "5");
    expect(days.value).toBe("5");
    expect(days.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("A whole number from 7 to 365")).toBeTruthy();
    await userEvent.type(days, "0");
    expect(days.value).toBe("50");
    expect(days.getAttribute("aria-invalid")).not.toBe("true");
    expect(last(onChange).winBack.afterDays).toBe(50);
  });

  it("keeps the typed days under a parent that changes an emptied value", async () => {
    const onChange = vi.fn();
    renderWithProviders(<Clamping onChange={onChange} />);
    const days = screen.getByLabelText("“We miss you” after, days") as HTMLInputElement;
    await userEvent.clear(days);
    expect(last(onChange).winBack.afterDays).toBe(7);
    await userEvent.type(days, "14");
    expect(days.value).toBe("14");
    expect(last(onChange).winBack.afterDays).toBe(14);
    await userEvent.tab();
    expect(days.value).toBe("14");
  });

  it("marks a rule the server refused", () => {
    renderWithProviders(
      <RemindersSection value={{ ...remindersForm(undefined), winBack: { on: true, afterDays: 30 } }} onChange={() => {}} refused="winBack" />,
    );
    expect(screen.getByLabelText("“We miss you” after, days").getAttribute("aria-invalid")).toBe("true");
  });

  it("is read-only when locked", () => {
    renderWithProviders(
      <RemindersSection value={{ ...remindersForm(undefined), winBack: { on: true, afterDays: 30 } }} onChange={() => {}} locked />,
    );
    for (const name of ["One stamp left", "Reward is waiting", "We miss you"]) {
      expect((screen.getByRole("switch", { name }) as HTMLButtonElement).disabled).toBe(true);
    }
    expect((screen.getByLabelText("“We miss you” after, days") as HTMLInputElement).disabled).toBe(true);
  });

  it("is in Russian for a Russian Owner", () => {
    renderWithProviders(<Echo initial={{ ...remindersForm(undefined), almostThere: { on: true, afterDays: 7 } }} />, { locale: "ru" });
    expect(screen.getByRole("switch", { name: "Осталась 1 отметка" })).toBeTruthy();
    expect(screen.getByLabelText("«Осталась 1 отметка» через, дней")).toBeTruthy();
  });
});
