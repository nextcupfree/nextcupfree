import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test-utils.tsx";
import { newLevelId, tierErrors, tierField, tiersForm, toTiers, type TiersForm } from "./tiers.ts";
import { TiersSection } from "./TiersSection.tsx";

function Echo({ onChange = () => {}, initial = tiersForm(undefined), receipts = false }: { onChange?: (f: TiersForm) => void; initial?: TiersForm; receipts?: boolean }) {
  const [value, setValue] = useState(initial);
  return (
    <TiersSection
      value={value}
      receiptsAllowed={receipts}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)?.[0] as TiersForm;
const level = (n: number) => screen.getByRole("group", { name: `Level ${n}` });
const saved = {
  basis: "visits" as const,
  periodDays: 180,
  levels: [
    { id: "silver", threshold: 5, bonusPercent: 50, attrs: { public: { title: "Серебро" } } },
    { id: "gold", threshold: 15, bonusPercent: 100, attrs: { public: { title: "Золото" } } },
  ],
};

describe("tiers form", () => {
  it("starts off with no levels", () => {
    expect(tiersForm(undefined)).toEqual({ on: false, basis: "visits", periodDays: 365, levels: [] });
    expect(toTiers(tiersForm(undefined))).toBeNull();
  });

  it("round-trips a saved block, keeping level ids", () => {
    const form = tiersForm(saved);
    expect(form.levels.map((l) => [l.id, l.title, l.threshold, l.bonusPercent])).toEqual([
      ["silver", "Серебро", 5, 50],
      ["gold", "Золото", 15, 100],
    ]);
    expect(toTiers(form)).toEqual(saved);
  });

  it("shows receipt thresholds in rubles and saves kopecks", () => {
    const block = { basis: "receipts" as const, periodDays: 365, levels: [{ id: "level-1", threshold: 500050, bonusPercent: 10, attrs: { public: { title: "VIP" } } }] };
    const form = tiersForm(block);
    expect(form.levels[0]?.threshold).toBe(5000.5);
    expect(toTiers(form)).toEqual(block);
  });

  it("generates free, valid level ids", () => {
    expect(newLevelId([])).toBe("level-1");
    expect(newLevelId([{ id: "level-1" }, { id: "level-3" }])).toBe("level-2");
    expect(newLevelId([{ id: "silver" }, { id: "level-1" }, { id: "level-2" }])).toMatch(/^[a-z0-9-]{1,32}$/);
    expect(newLevelId([{ id: "silver" }, { id: "level-1" }, { id: "level-2" }])).toBe("level-3");
  });

  it("checks increasing thresholds and non-decreasing bonuses", () => {
    const form: TiersForm = {
      on: true,
      basis: "visits",
      periodDays: 365,
      levels: [
        { id: "a", title: "A", threshold: 10, bonusPercent: 100 },
        { id: "b", title: "B", threshold: 10, bonusPercent: 50 },
        { id: "c", title: "", threshold: 20, bonusPercent: 600 },
      ],
    };
    const errors = tierErrors(form, true);
    expect(errors.levels[0]).toEqual({});
    expect(errors.levels[1]).toEqual({ threshold: "order", bonusPercent: "order" });
    expect(errors.levels[2]).toEqual({ title: "required", bonusPercent: "range" });
    expect(tierErrors({ ...form, on: false }, true).levels).toEqual([]);
  });

  it("refuses receipts without a counter with earn and periods out of range", () => {
    const form: TiersForm = { on: true, basis: "receipts", periodDays: 20, levels: [{ id: "a", title: "A", threshold: 100, bonusPercent: 10 }] };
    expect(tierErrors(form, false)).toMatchObject({ basis: "receipts", periodDays: "range" });
  });

  it.each([
    ["tiers.basis", "basis"],
    ["tiers.periodDays", "periodDays"],
    ["tiers.levels.1.threshold", "levels.1.threshold"],
    ["tiers.levels.0.bonusPercent", "levels.0.bonusPercent"],
    ["tiers.levels.2.id", "levels.2.title"],
    ["tiers.levels.0.attrs.public.title", "levels.0.title"],
    ["tiers.levels", "levels"],
    ["tiers", "levels"],
    ["referral.counter", undefined],
  ])("maps the refused field %s", (path, field) => {
    expect(tierField(path)).toBe(field);
  });
});

describe("TiersSection", () => {
  it("turns tiers on with a first level", async () => {
    const onChange = vi.fn();
    renderWithProviders(<Echo onChange={onChange} />);
    expect(screen.getByRole("group", { name: "Tiers" })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Level 1" })).toBeNull();
    await userEvent.click(screen.getByRole("switch", { name: "Customer tiers" }));
    const form = last(onChange);
    expect(form.on).toBe(true);
    expect(form.levels).toHaveLength(1);
    expect(form.levels[0]).toMatchObject({ id: "level-1", title: "Silver", threshold: 5, bonusPercent: 50 });
    expect((within(level(1)).getByLabelText("Name") as HTMLInputElement).value).toBe("Silver");
    expect((screen.getByLabelText("Count over the last, days") as HTMLInputElement).value).toBe("365");
  });

  it("adds levels up to five and removes them", async () => {
    const onChange = vi.fn();
    renderWithProviders(<Echo onChange={onChange} initial={tiersForm(saved)} />);
    await userEvent.click(screen.getByRole("button", { name: "Add a level" }));
    expect(last(onChange).levels.map((l) => l.id)).toEqual(["silver", "gold", "level-1"]);
    expect(last(onChange).levels[2]).toMatchObject({ threshold: 30, bonusPercent: 150 });
    await userEvent.click(screen.getByRole("button", { name: "Add a level" }));
    await userEvent.click(screen.getByRole("button", { name: "Add a level" }));
    expect(last(onChange).levels).toHaveLength(5);
    expect((screen.getByRole("button", { name: "Add a level" }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(within(level(1)).getByRole("button", { name: "Remove level 1" }));
    expect(last(onChange).levels.map((l) => l.id)).toEqual(["gold", "level-1", "level-2", "level-3"]);
    await userEvent.click(screen.getByRole("button", { name: "Add a level" }));
    // Ids of the kept levels never change; a new level takes a free one.
    expect(last(onChange).levels.map((l) => l.id)).toEqual(["gold", "level-1", "level-2", "level-3", "level-4"]);
  });

  it("keeps at least one level", () => {
    renderWithProviders(<Echo initial={{ ...tiersForm(saved), levels: tiersForm(saved).levels.slice(0, 1) }} />);
    expect((within(level(1)).getByRole("button", { name: "Remove level 1" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("edits a level and marks a threshold that does not grow", async () => {
    const onChange = vi.fn();
    renderWithProviders(<Echo onChange={onChange} initial={tiersForm(saved)} />);
    const title = within(level(2)).getByLabelText("Name");
    await userEvent.clear(title);
    await userEvent.type(title, "Платина");
    expect(last(onChange).levels[1]?.title).toBe("Платина");
    const threshold = within(level(2)).getByLabelText("Visits from") as HTMLInputElement;
    await userEvent.clear(threshold);
    await userEvent.type(threshold, "5");
    expect(threshold.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("More than the previous level.")).toBeTruthy();
    const bonus = within(level(2)).getByLabelText("Bonus to accruals, %") as HTMLInputElement;
    await userEvent.clear(bonus);
    await userEvent.type(bonus, "20");
    expect(bonus.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("From 1 to 500, not less than the previous level.")).toBeTruthy();
  });

  it("disables receipts without a counter with earn", () => {
    renderWithProviders(<Echo initial={tiersForm(saved)} />);
    expect((screen.getByRole("radio", { name: "Receipt total" }) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText("The receipt total works only with cashback.")).toBeTruthy();
  });

  it("asks for thresholds in rubles with receipts", async () => {
    const onChange = vi.fn();
    renderWithProviders(<Echo onChange={onChange} initial={tiersForm(saved)} receipts />);
    await userEvent.click(screen.getByRole("radio", { name: "Receipt total" }));
    expect(last(onChange).basis).toBe("receipts");
    const threshold = within(level(1)).getByLabelText("Receipts from, ₽");
    await userEvent.clear(threshold);
    await userEvent.type(threshold, "1500,5");
    expect(toTiers(last(onChange))?.levels[0]?.threshold).toBe(150050);
  });

  it("marks a field the server refused", () => {
    renderWithProviders(<TiersSection value={tiersForm(saved)} onChange={() => {}} receiptsAllowed={false} refused="levels.1.threshold" />);
    expect(within(level(2)).getByLabelText("Visits from").getAttribute("aria-invalid")).toBe("true");
    expect(within(level(1)).getByLabelText("Visits from").getAttribute("aria-invalid")).not.toBe("true");
  });

  it("is read-only when locked", () => {
    renderWithProviders(<TiersSection value={tiersForm(saved)} onChange={() => {}} receiptsAllowed locked />);
    expect((screen.getByRole("switch", { name: "Customer tiers" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("radio", { name: "Visits" }) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText("Count over the last, days") as HTMLInputElement).disabled).toBe(true);
    expect((within(level(1)).getByLabelText("Name") as HTMLInputElement).disabled).toBe(true);
    expect((within(level(1)).getByLabelText("Visits from") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Add a level" }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(level(2)).getByRole("button", { name: "Remove level 2" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("is in Russian for a Russian Owner", async () => {
    renderWithProviders(<Echo />, { locale: "ru" });
    await userEvent.click(screen.getByRole("switch", { name: "Уровни клиентов" }));
    expect((within(screen.getByRole("group", { name: "Уровень 1" })).getByLabelText("Название") as HTMLInputElement).value).toBe("Серебро");
    expect(screen.getByRole("radio", { name: "Визитам" })).toBeTruthy();
  });
});
