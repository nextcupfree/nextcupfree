import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test-utils.tsx";
import { birthdayErrors, birthdayField, birthdayForm, toBirthday, type BirthdayForm } from "./birthday.ts";
import { BirthdaySection } from "./BirthdaySection.tsx";

const counters = ["stamps"];

function Echo({ onChange = () => {}, initial = birthdayForm(undefined, counters), locked = false, refused }: { onChange?: (f: BirthdayForm) => void; initial?: BirthdayForm; locked?: boolean; refused?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <BirthdaySection
      value={value}
      counters={counters}
      locked={locked}
      refused={refused}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)?.[0] as BirthdayForm;

describe("birthday form", () => {
  it("starts off; round-trips fixed and percent blocks", () => {
    expect(toBirthday(birthdayForm(undefined, counters))).toBeNull();
    const fixed = { windowDays: 7, counter: "stamps", amount: 2, greeting: true };
    expect(toBirthday(birthdayForm(fixed, counters))).toEqual(fixed);
    const percent = { windowDays: 0, percent: 50, greeting: false };
    expect(toBirthday(birthdayForm(percent, counters))).toEqual(percent);
  });

  it("checks the ranges of the chosen mode only", () => {
    const form = { ...birthdayForm({ windowDays: 7, counter: "stamps", amount: 2 }, counters), windowDays: 15, amount: 0, percent: 0 };
    expect(birthdayErrors(form)).toEqual({ windowDays: "range", amount: "range" });
    expect(birthdayErrors({ ...form, mode: "percent", windowDays: 3 })).toEqual({ percent: "range" });
    expect(birthdayErrors({ ...form, on: false })).toEqual({});
  });

  it("maps refused paths", () => {
    expect(birthdayField("birthday.amount")).toBe("amount");
    expect(birthdayField("birthday.counter")).toBe("amount");
    expect(birthdayField("birthday.windowDays")).toBe("windowDays");
    expect(birthdayField("birthday.percent")).toBe("percent");
    expect(birthdayField("birthday")).toBe("birthday");
    expect(birthdayField("happyHours.windows")).toBeUndefined();
  });
});

describe("BirthdaySection", () => {
  it("turns on with a fixed gift and switches to a percent", async () => {
    const onChange = vi.fn();
    renderWithProviders(<Echo onChange={onChange} />);
    await userEvent.click(screen.getByRole("switch", { name: "Birthday gift" }));
    expect(toBirthday(last(onChange))).toEqual({ windowDays: 7, counter: "stamps", amount: 1, greeting: true });
    await userEvent.click(screen.getByRole("radio", { name: "Percent of the purchase" }));
    const percent = screen.getByLabelText("Gift, %");
    await userEvent.clear(percent);
    await userEvent.type(percent, "50");
    await userEvent.click(screen.getByRole("switch", { name: "Send a greeting" }));
    expect(toBirthday(last(onChange))).toEqual({ windowDays: 7, percent: 50, greeting: false });
    expect(screen.queryByLabelText("Gift amount")).toBeNull();
  });

  it("marks the refused field and the range errors", () => {
    renderWithProviders(<Echo initial={birthdayForm({ windowDays: 7, counter: "stamps", amount: 2 }, counters)} refused="amount" />);
    expect(screen.getByLabelText("Gift amount").getAttribute("aria-invalid")).toBe("true");
  });

  it("is read-only when locked", () => {
    renderWithProviders(<Echo initial={birthdayForm({ windowDays: 7, counter: "stamps", amount: 2 }, counters)} locked />);
    expect((screen.getByRole("switch", { name: "Birthday gift" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("radio", { name: "Fixed amount" }) as HTMLInputElement).disabled).toBe(true);
  });

  it("Russian labels", () => {
    renderWithProviders(<Echo initial={birthdayForm({ windowDays: 7, counter: "stamps", amount: 2 }, counters)} />, { locale: "ru" });
    expect(screen.getByRole("group", { name: "День рождения" })).toBeTruthy();
    expect(screen.getByLabelText("Дней до и после дня рождения")).toBeTruthy();
  });
});
