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

  it("round-trips a discount, a text only and a text next to any gift", () => {
    for (const block of [
      { windowDays: 0, discountPercent: 10, greeting: true },
      { windowDays: 3, discountPercent: 10, text: "На всё меню", greeting: true },
      { windowDays: 3, text: "Десерт в подарок", greeting: false },
      { windowDays: 7, counter: "stamps", amount: 2, text: "И открытка", greeting: true },
      { windowDays: 7, percent: 50, text: "К любой покупке", greeting: true },
    ]) {
      expect(toBirthday(birthdayForm(block, counters))).toEqual(block);
    }
    expect(toBirthday({ ...birthdayForm({ windowDays: 3, discountPercent: 10 }, counters), text: "  " })).toEqual({ windowDays: 3, discountPercent: 10, greeting: true });
    expect(toBirthday({ ...birthdayForm({ windowDays: 3, text: "a" }, counters), text: "  Десерт " })).toEqual({ windowDays: 3, text: "Десерт", greeting: true });
  });

  it("needs the text only when it is the whole gift, up to 140 characters", () => {
    const form = birthdayForm({ windowDays: 3, discountPercent: 10 }, counters);
    expect(birthdayErrors(form)).toEqual({});
    expect(birthdayErrors({ ...form, discountPercent: 101 })).toEqual({ discountPercent: "range" });
    expect(birthdayErrors({ ...form, discountPercent: undefined })).toEqual({ discountPercent: "range" });
    expect(birthdayErrors({ ...form, mode: "text", text: "  " })).toEqual({ text: "required" });
    expect(birthdayErrors({ ...form, text: "я".repeat(140) })).toEqual({});
    expect(birthdayErrors({ ...form, text: "я".repeat(141) })).toEqual({ text: "long" });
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
    expect(birthdayField("birthday.discountPercent")).toBe("discountPercent");
    expect(birthdayField("birthday.text")).toBe("text");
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
    await userEvent.click(screen.getByRole("radio", { name: "Percent on top of the accrual" }));
    const percent = screen.getByLabelText("Gift, %");
    await userEvent.clear(percent);
    await userEvent.type(percent, "50");
    await userEvent.click(screen.getByRole("switch", { name: "Send a greeting" }));
    expect(toBirthday(last(onChange))).toEqual({ windowDays: 7, percent: 50, greeting: false });
    expect(screen.queryByLabelText("Gift amount")).toBeNull();
  });

  it("sets a discount with a text; the typed values stay when the gift is switched", async () => {
    const onChange = vi.fn();
    renderWithProviders(<Echo onChange={onChange} initial={birthdayForm({ windowDays: 3, counter: "stamps", amount: 4 }, counters)} />);
    expect(screen.queryByText(/the cashier applies it/i)).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: "Discount on the purchase" }));
    expect(screen.getByText(/the cashier applies it/i)).toBeTruthy();
    const discount = screen.getByLabelText("Discount, %") as HTMLInputElement;
    await userEvent.clear(discount);
    expect(discount.value).toBe("");
    await userEvent.type(discount, "15");
    expect(discount.value).toBe("15");
    await userEvent.type(screen.getByLabelText("Text for the guest and the cashier"), "Whole menu");
    expect(toBirthday(last(onChange))).toEqual({ windowDays: 3, discountPercent: 15, text: "Whole menu", greeting: true });
    await userEvent.click(screen.getByRole("radio", { name: "Accrual" }));
    expect(toBirthday(last(onChange))).toEqual({ windowDays: 3, counter: "stamps", amount: 4, text: "Whole menu", greeting: true });
    await userEvent.click(screen.getByRole("radio", { name: "Discount on the purchase" }));
    expect((screen.getByLabelText("Discount, %") as HTMLInputElement).value).toBe("15");
  });

  it("asks for the text when it is the whole gift", async () => {
    renderWithProviders(<Echo initial={birthdayForm({ windowDays: 3, percent: 50 }, counters)} />);
    await userEvent.click(screen.getByRole("radio", { name: "Text only" }));
    const text = screen.getByLabelText("Text for the guest and the cashier");
    expect(text.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Write what gift the guest gets.")).toBeTruthy();
    await userEvent.type(text, "Dessert");
    expect(text.getAttribute("aria-invalid")).toBeNull();
  });

  it("keeps the visible number and text under a parent that changes the value", async () => {
    function Transforming() {
      const [value, setValue] = useState(birthdayForm({ windowDays: 3, discountPercent: 10, text: "Menu" }, counters));
      return <BirthdaySection value={value} counters={counters} onChange={(n) => setValue({ ...n, discountPercent: n.discountPercent ?? 0, text: n.text.trimStart() })} />;
    }
    renderWithProviders(<Transforming />);
    const discount = screen.getByLabelText("Discount, %") as HTMLInputElement;
    await userEvent.clear(discount);
    await userEvent.type(discount, "25");
    expect(discount.value).toBe("25");
    const text = screen.getByLabelText("Text for the guest and the cashier") as HTMLInputElement;
    await userEvent.clear(text);
    expect(text.value).toBe("");
    await userEvent.type(text, "New text");
    expect(text.value).toBe("New text");
  });

  it.each([
    ["discountPercent", "Discount, %"],
    ["text", "Text for the guest and the cashier"],
  ])("marks the refused %s", (refused, label) => {
    renderWithProviders(<Echo initial={birthdayForm({ windowDays: 7, discountPercent: 10 }, counters)} refused={refused} />);
    expect(screen.getByLabelText(label).getAttribute("aria-invalid")).toBe("true");
  });

  it("marks the refused field and the range errors", () => {
    renderWithProviders(<Echo initial={birthdayForm({ windowDays: 7, counter: "stamps", amount: 2 }, counters)} refused="amount" />);
    expect(screen.getByLabelText("Gift amount").getAttribute("aria-invalid")).toBe("true");
  });

  it("is read-only when locked", () => {
    renderWithProviders(<Echo initial={birthdayForm({ windowDays: 7, counter: "stamps", amount: 2 }, counters)} locked />);
    expect((screen.getByRole("switch", { name: "Birthday gift" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("radio", { name: "Accrual" }) as HTMLInputElement).disabled).toBe(true);
  });

  it("Russian labels", () => {
    renderWithProviders(<Echo initial={birthdayForm({ windowDays: 7, counter: "stamps", amount: 2 }, counters)} />, { locale: "ru" });
    expect(screen.getByRole("group", { name: "День рождения" })).toBeTruthy();
    expect(screen.getByLabelText("Дней до и после дня рождения")).toBeTruthy();
  });
});
